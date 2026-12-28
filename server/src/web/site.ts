// The site's files and pages, served by Fastify (phase 9, plan "Serving
// without nginx"; @fastify/static).
//
//   /            web/dist: the desktop site. Hashed files under /assets/ are
//                kept a year; other files (favicon, images) a day.
//   /m/          mobile/dist: the mobile app. /m/assets/ and workbox's hashed
//                runtime a year; sw.js, the scripts it imports (sw-takeover.js,
//                /push/sw.js) and the manifest are checked on every visit (a
//                cached copy would keep phones on an old version).
//   /avatars/    CASSY_AVATAR_DIR: only names like 123-456789.webp (never a
//                .tmp file or a listing), kept a year (a new picture gets a
//                new name).
//   pages        a GET or HEAD that accepts HTML (text/html, */* or no Accept
//                header at all), outside /api and the file
//                folders, with no file extension, gets the app's index.html
//                with a fresh nonce (src/web/page.ts); the Vue router shows
//                its own "not found". Under /m/ it is the mobile app's page.
//   misses       /api answers its JSON 404; a path with a file extension
//                (.php, .txt, …) or a request that wants only other types gets a
//                plain 404, never the app's page.
//
// With CASSY_WEB_ASSETS_DIR set, the versioned files come from the shared
// web_assets folder first (src/web/assets.ts), so old and new copies can
// serve each other's files during a deploy.

import { mkdirSync, readFileSync } from 'node:fs';
import { basename, join, sep } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { AVATAR_NAME } from '../avatars/names.ts';
import { apiError } from '../api/errors.ts';
import { addSharedAssets, isVersioned, SHARED_ASSET_TOUCH_MS } from './assets.ts';
import { pathOf } from './hooks.ts';
import { newNonce, pageHeaders, pageHtml } from './page.ts';

/**
 * The desktop page's login: GET /api/me's answer for this request, null when logged out,
 * undefined to leave it out (the app then asks /api/me itself). The app gives it (api/app.ts).
 */
export type PageLogin = (req: FastifyRequest, reply: FastifyReply) => Promise<object | null | undefined>;

/**
 * The page's login, or undefined when there's none to give or reading it failed: the page
 * still goes out (the app asks /api/me itself), only the trip it saves is lost.
 *
 * @param req - the page request
 * @param reply - its answer
 * @param login - the app's login reader, if any
 * @returns the login for pageHtml
 */
async function pageLoginOf(req: FastifyRequest, reply: FastifyReply, login: PageLogin | undefined): Promise<object | null | undefined> {
  if (!login) return undefined;
  try {
    return await login(req, reply);
  } catch (err) {
    req.log.warn({ err }, 'page login: not read, the app asks /api/me');
    return undefined;
  }
}

/** Where the site's files are. */
export interface SiteOptions {
  /** The desktop site's build (web/dist), or null: not served (development uses Vite). */
  webDist: string | null;
  /** The mobile app's build (mobile/dist), or null: not served. */
  mobileDist: string | null;
  /** The avatars folder (CASSY_AVATAR_DIR), or null: /avatars/ not served. */
  avatarDir: string | null;
  /** The shared web_assets folder (CASSY_WEB_ASSETS_DIR), or null: each copy serves only its own build. */
  sharedAssets: string | null;
}

/** Hashed files: their names change with their content, so they never change. */
export const IMMUTABLE = 'public, max-age=31536000, immutable';
/** Other files (favicon, images): a day, so a change shows up by tomorrow at the latest. */
export const ONE_DAY = 'public, max-age=86400';
/** Checked with the server on every use (pages, sw.js, the manifest). */
export const NO_CACHE = 'no-cache';

/** Path prefixes that are never a page: their misses are real 404s. */
const NOT_PAGES = ['/api/', '/assets/', '/m/assets/', '/avatars/'];

/**
 * The Content Security Policy for the mobile app's page.
 *
 * @param nonce - this request's nonce, the only way an inline style may run (Vuetify's theme)
 * @returns the policy
 */
export function mobilePolicy(nonce: string): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/**
 * Which page a missed request gets.
 *
 * @param method - the request method
 * @param path - the address path, without the query string
 * @param accept - the Accept header: text/html, the any-type wildcard, or no header at all counts as accepting HTML
 * @returns `web` or `mobile` for the app's page, or null for a real 404
 * @example
 *   pageFor('GET', '/game/123', 'text/html') // 'web'
 *   pageFor('GET', '/index.php', 'text/html') // null: a file extension
 *   pageFor('GET', '/api/nothing', 'text/html') // null
 */
export function pageFor(method: string, path: string, accept: string | undefined): 'web' | 'mobile' | null {
  if (method !== 'GET' && method !== 'HEAD') return null;
  if (path === '/api' || NOT_PAGES.some((p) => path.startsWith(p))) return null;
  if (accept !== undefined && !accept.includes('text/html') && !accept.includes('*/*')) return null;
  const last = path.slice(path.lastIndexOf('/') + 1);
  if (/\.[A-Za-z0-9]+$/.test(last)) return null;
  return path.startsWith('/m/') ? 'mobile' : 'web';
}

/**
 * The Cache-Control for a file the static server sends.
 *
 * @param rel - the file's path relative to its root, with `/` separators
 * @returns the {@link IMMUTABLE} value for versioned files, {@link NO_CACHE} for the service workers, their imported scripts and the manifest, else {@link ONE_DAY}
 */
export function cacheControlFor(rel: string): string {
  if (isVersioned(rel)) return IMMUTABLE;
  if (WORKER_FILES.has(rel) || rel === 'manifest.webmanifest') return NO_CACHE;
  return ONE_DAY;
}

/**
 * The service workers and the scripts they import: checked on every use. A browser
 * may take an imported script from its own cache when the worker updates, so a day's
 * caching would leave installed apps on old push code (the tap handling) for a day.
 */
const WORKER_FILES = new Set(['sw.js', 'sw-takeover.js', 'push/sw.js']);

/**
 * A file's path relative to whichever of the roots holds it.
 *
 * @param path - the file's absolute path
 * @param roots - the static server's roots
 * @returns the relative path with `/` separators
 */
function relativeTo(path: string, roots: readonly string[]): string {
  for (const root of roots) {
    const prefix = root.endsWith(sep) ? root : root + sep;
    if (path.startsWith(prefix)) return path.slice(prefix.length).split(sep).join('/');
  }
  return basename(path);
}

/**
 * Read an app's index.html once, at start-up.
 *
 * @param dist - the build folder
 * @returns the page's text
 * @throws Error when the build has no index.html (a broken image: better not to start)
 */
function readPage(dist: string): string {
  try {
    return readFileSync(join(dist, 'index.html'), 'utf8');
  } catch {
    throw new Error(`${join(dist, 'index.html')} is missing: build the app first`);
  }
}

/**
 * Serve the site's files and pages, and answer every miss.
 *
 * @param app - the root app (call after the hooks, before or after the /api routes)
 * @param options - the build folders, the avatars folder and the shared folder; null skips the files
 * @param login - the desktop page's login (GET /api/me's answer, null logged out, undefined to let the app ask); none leaves it out
 * @throws Error when a configured build has no index.html
 */
export function siteRoutes(app: FastifyInstance, options: SiteOptions | null, login?: PageLogin): void {
  const webPage = options?.webDist ? readPage(options.webDist) : null;
  const mobilePage = options?.mobileDist ? readPage(options.mobileDist) : null;
  const shared = options?.sharedAssets ?? null;
  // The shared folders exist before the static server checks its roots.
  if (shared && options?.webDist) mkdirSync(join(shared, 'web'), { recursive: true });
  if (shared && options?.mobileDist) mkdirSync(join(shared, 'm'), { recursive: true });

  if (options?.webDist) {
    const roots = [...(shared ? [join(shared, 'web')] : []), options.webDist];
    void app.register(fastifyStatic, {
      root: roots,
      prefix: '/',
      wildcard: true,
      index: false,
      list: false,
      dotfiles: 'ignore',
      cacheControl: false,
      // index.html only as the page, with its nonce; a versioned file only from its folder.
      allowedPath: (path) => path !== '/index.html' && !path.endsWith('/'),
      setHeaders: (reply, path) => void reply.header('Cache-Control', cacheControlFor(relativeTo(path, roots))),
    });
  }

  if (options?.mobileDist) {
    const roots = [...(shared ? [join(shared, 'm')] : []), options.mobileDist];
    void app.register(fastifyStatic, {
      root: roots,
      prefix: '/m/',
      wildcard: true,
      index: false,
      list: false,
      dotfiles: 'ignore',
      cacheControl: false,
      decorateReply: false,
      allowedPath: (path) => path !== '/index.html' && !path.endsWith('/'),
      setHeaders: (reply, path) => {
        const rel = relativeTo(path, roots);
        void reply.header('Cache-Control', cacheControlFor(rel));
        // The service worker runs under its own script's policy: it fetches and imports from this site.
        if (rel === 'sw.js') void reply.header('Content-Security-Policy', "default-src 'self'; object-src 'none'");
      },
    });
  }

  if (options?.avatarDir) {
    void app.register(fastifyStatic, {
      root: options.avatarDir,
      prefix: '/avatars/',
      wildcard: true,
      index: false,
      list: false,
      dotfiles: 'ignore',
      cacheControl: false,
      decorateReply: false,
      allowedPath: (path) => AVATAR_NAME.test(path.slice(1)),
      setHeaders: (reply) => void reply.header('Cache-Control', IMMUTABLE),
    });
  }

  if (shared && options) {
    const sources = [
      ...(options.webDist ? [{ dist: options.webDist, name: 'web' as const }] : []),
      ...(options.mobileDist ? [{ dist: options.mobileDist, name: 'm' as const }] : []),
    ];
    const addAll = async () => {
      for (const source of sources) {
        const { added, kept } = await addSharedAssets(shared, source);
        app.log.info({ app: source.name, added, kept }, 'shared assets');
      }
    };
    let timer: NodeJS.Timeout | null = null;
    app.addHook('onReady', async () => {
      await addAll();
      timer = setInterval(() => void addAll().catch((err: unknown) => app.log.error({ err }, 'shared assets: refresh failed')), SHARED_ASSET_TOUCH_MS);
      timer.unref();
    });
    app.addHook('onClose', async () => {
      if (timer) clearInterval(timer);
    });
  }

  app.setNotFoundHandler((req, reply) => notFound(req, reply, webPage, mobilePage, login));
}

/**
 * Answer a request nothing else served: the app's page, a redirect to /m/, or a 404.
 *
 * @param req - the request
 * @param reply - its answer
 * @param webPage - the desktop site's index.html, or null
 * @param mobilePage - the mobile app's index.html, or null
 * @param login - the desktop page's login, if the app gives one
 * @returns the reply
 */
async function notFound(
  req: FastifyRequest,
  reply: FastifyReply,
  webPage: string | null,
  mobilePage: string | null,
  login: PageLogin | undefined,
): Promise<FastifyReply> {
  const path = pathOf(req.url);
  if (path === '/api' || path.startsWith('/api/')) {
    return reply.code(404).send(apiError('not_found', 'There is nothing at this address.'));
  }
  if (path === '/m' && mobilePage && (req.method === 'GET' || req.method === 'HEAD')) {
    return reply.redirect('/m/', 301);
  }
  const which = pageFor(req.method, path, req.headers.accept);
  if (which === 'web' && webPage) {
    const nonce = newNonce();
    return reply.headers(pageHeaders(nonce)).send(pageHtml(webPage, nonce, await pageLoginOf(req, reply, login)));
  }
  if (which === 'mobile' && mobilePage) {
    const nonce = newNonce();
    return reply
      .headers({ ...pageHeaders(nonce), 'Content-Security-Policy': mobilePolicy(nonce) })
      .send(pageHtml(mobilePage, nonce));
  }
  // Not the app's page: a plain 404 for files and anything else (the API's JSON 404 above).
  if (!webPage && !mobilePage) return reply.code(404).send(apiError('not_found', 'There is nothing at this address.'));
  return reply.code(404).type('text/plain; charset=utf-8').send('Not found\n');
}
