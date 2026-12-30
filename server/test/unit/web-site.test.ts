// The site's files and pages (src/web/site.ts) and the shared assets folder
// for mixed versions during a deploy (src/web/assets.ts), on throwaway
// folders standing in for web/dist, mobile/dist and the avatars volume.
import { mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import type { callProc } from '../../src/db/callProc.ts';
import { addSharedAssets, isVersioned, SHARED_ASSET_MAX_AGE_DAYS, sweepSharedAssets } from '../../src/web/assets.ts';
import { cacheControlFor, IMMUTABLE, NO_CACHE, ONE_DAY, pageFor, type SiteOptions } from '../../src/web/site.ts';
import { dailyTasks } from '../../src/jobs/cli.ts';
import type { AuthLib } from '../../src/api/session.ts';
import { fakeAuth } from '../support/fake-auth.ts';

const top = mkdtempSync(join(tmpdir(), 'cassy-site-'));
afterAll(() => rmSync(top, { recursive: true, force: true }));

/**
 * Write files under a folder.
 *
 * @param root - the folder
 * @param files - relative path → content
 * @returns the folder
 */
function tree(root: string, files: Record<string, string>): string {
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), body);
  }
  return root;
}

const WEB_PAGE =
  '<!doctype html><meta name="csp-nonce" content="__CSP_NONCE__"><div id="app"></div><script type="application/json" id="cassy-me">__CASSY_ME__</script>';

/**
 * A desktop build of one version.
 *
 * @param version - a word that goes into the hashed file names
 * @returns the build folder
 */
function webBuild(version: string): string {
  return tree(join(top, `web-${version}`), {
    'index.html': WEB_PAGE,
    [`assets/index-${version}.js`]: `console.log('${version}')`,
    [`assets/index-${version}.css`]: 'body{}',
    'favicon.ico': 'ico',
    'images/High_small.png': 'png',
    '.secret': 'nope',
  });
}

/**
 * A mobile build of one version.
 *
 * @param version - a word that goes into the hashed file names
 * @returns the build folder
 */
function mobileBuild(version: string): string {
  return tree(join(top, `mobile-${version}`), {
    'index.html': '<!doctype html><title>Cassandra</title>',
    [`assets/index-${version}.js`]: 'm',
    'sw.js': 'self',
    'manifest.webmanifest': '{}',
    [`workbox-${version}.js`]: 'wb',
    'icon-192.png': 'png',
  });
}

const avatars = tree(join(top, 'avatars'), {
  '123-456789.webp': 'webp',
  '123-456789.webp.tmp': 'half',
  'notes.txt': 'x',
  'sub/124-1.webp': 'webp',
});

/**
 * An app serving the given folders, with a fake database and login.
 *
 * @param site - the folders
 * @param auth - the login library (default: the fake, whose "who" cookie names the user)
 * @returns the app
 */
function siteApp(site: Partial<SiteOptions>, auth: AuthLib = fakeAuth()) {
  return buildApp(
    {
      logLevel: 'silent',
      trustProxy: false,
      site: { webDist: null, mobileDist: null, avatarDir: avatars, sharedAssets: null, ...site },
    },
    { auth, live: null, callProc: (async () => [{ db_time: null }]) as unknown as typeof callProc },
  );
}

const HTML = { accept: 'text/html,application/xhtml+xml,*/*;q=0.8' };
const web1 = webBuild('aaa111');
const mobile1 = mobileBuild('bbb222');

describe('which misses get the page', () => {
  it.each([
    ['GET', '/', HTML.accept, 'web'],
    ['GET', '/game/123', HTML.accept, 'web'],
    ['HEAD', '/players/Beowulf', HTML.accept, 'web'],
    ['GET', '/game/123/voteviewer', HTML.accept, 'web'],
    ['GET', '/m/', HTML.accept, 'mobile'],
    ['GET', '/m/chat/12', HTML.accept, 'mobile'],
    ['GET', '/index.php', HTML.accept, null],
    ['GET', '/robots.txt', HTML.accept, null],
    ['GET', '/game/1.json', HTML.accept, null],
    ['GET', '/api/nothing', HTML.accept, null],
    ['GET', '/api', HTML.accept, null],
    ['GET', '/assets/gone', HTML.accept, null],
    ['GET', '/m/assets/gone', HTML.accept, null],
    ['GET', '/avatars/gone', HTML.accept, null],
    ['GET', '/game/123', 'application/json', null],
    ['GET', '/game/123', undefined, 'web'],
    ['GET', '/game/123', '*/*', 'web'],
    ['GET', '/game/123', 'application/json, text/plain', null],
    ['POST', '/game/123', HTML.accept, null],
  ])('%s %s (%s): %s', (method, path, accept, which) => {
    expect(pageFor(method, path, accept)).toBe(which);
  });
});

describe('cache rules by file', () => {
  it.each([
    ['assets/index-abc.js', IMMUTABLE],
    ['assets/fonts/x.woff2', IMMUTABLE],
    ['workbox-1a2b3c4d.js', IMMUTABLE],
    ['sw.js', NO_CACHE],
    ['sw-takeover.js', NO_CACHE],
    ['push/sw.js', NO_CACHE],
    ['manifest.webmanifest', NO_CACHE],
    ['favicon.ico', ONE_DAY],
    ['images/High_small.png', ONE_DAY],
  ])('%s: %s', (rel, rule) => {
    expect(cacheControlFor(rel)).toBe(rule);
  });
});

describe('the desktop site', () => {
  const app = siteApp({ webDist: web1, mobileDist: mobile1 });

  it('a page address gets index.html with a fresh nonce matching its CSP, never cached', async () => {
    const a = await app.inject({ method: 'GET', url: '/game/123?x=1', headers: HTML });
    const b = await app.inject({ method: 'GET', url: '/', headers: HTML });
    expect(a.statusCode).toBe(200);
    expect(a.headers['content-type']).toBe('text/html; charset=utf-8');
    expect(a.headers['cache-control']).toBe('private, no-cache');
    expect(a.headers.vary).toContain('Cookie');
    const nonce = /content="([^"]+)"/.exec(a.body)![1]!;
    expect(nonce).not.toBe('__CSP_NONCE__');
    expect(a.headers['content-security-policy']).toContain(`'nonce-${nonce}'`);
    expect(a.headers['content-security-policy']).not.toContain('unsafe-inline');
    // The main site may be framed by our own pages only (the mobile app's page for it).
    expect(a.headers['content-security-policy']).toContain("frame-ancestors 'self'");
    expect(b.body).not.toContain(nonce);
    expect(a.headers['x-content-type-options']).toBe('nosniff');
    expect(a.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  });

  describe('the page carries its login (GET /api/me, one trip fewer)', () => {
    const login = (body: string): string => /id="cassy-me">([^<]*)<\/script>/.exec(body)?.[1] ?? 'no tag';
    const page = (a: ReturnType<typeof siteApp>, cookie?: string) =>
      a.inject({ method: 'GET', url: '/game/123', headers: { ...HTML, ...(cookie ? { cookie } : {}) } });

    it('logged out: null', async () => {
      expect(login((await page(app)).body)).toBe('null');
    });

    it("logged in: /api/me's answer", async () => {
      expect(JSON.parse(login((await page(app, 'who=player')).body))).toEqual({ id: 3, name: 'P1', level: 3, avatar: null, passwordBreached: false });
    });

    it('blocked: left out and not logged out here, so /api/me logs them out with the message', async () => {
      const auth = fakeAuth();
      const res = await page(siteApp({ webDist: web1 }, auth), 'who=blocked');
      expect(login(res.body)).toBe('');
      expect(auth.calls.loggedOut).toEqual([]);
    });

    it("the login can't be read: the page still goes out, without it", async () => {
      const auth = fakeAuth();
      auth.resolveSession = async () => {
        throw new Error('database down');
      };
      const res = await page(siteApp({ webDist: web1 }, auth), 'who=player');
      expect(res.statusCode).toBe(200);
      expect(login(res.body)).toBe('');
    });

    it('a name cannot end the tag, and a $ in it stays as typed', async () => {
      const auth = fakeAuth();
      auth.resolveSession = async () => ({ user: { id: 4, name: '</script><b>$&', level: 3 }, token: null, cookies: [] });
      const res = await page(siteApp({ webDist: web1 }, auth), 'who=x');
      expect(res.body).not.toContain('</script><b>');
      expect(JSON.parse(login(res.body)).name).toBe('</script><b>$&');
    });
  });

  it('HEAD of a page answers 200 with no body', async () => {
    const res = await app.inject({ method: 'HEAD', url: '/game/123', headers: HTML });
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe('');
  });

  it('hashed files are kept a year, with their own type and the locked CSP', async () => {
    const res = await app.inject({ method: 'GET', url: '/assets/index-aaa111.js' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe("console.log('aaa111')");
    expect(res.headers['content-type']).toMatch(/^(text|application)\/javascript/);
    expect(res.headers['cache-control']).toBe(IMMUTABLE);
    expect(res.headers['content-security-policy']).toBe("default-src 'none'; frame-ancestors 'none'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  it('other files are kept a day', async () => {
    for (const url of ['/favicon.ico', '/images/High_small.png']) {
      const res = await app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(200);
      expect(res.headers['cache-control']).toBe(ONE_DAY);
    }
  });

  it.each([
    ['a missing file with an extension', '/index.php'],
    ['a missing asset', '/assets/index-zzz999.js'],
    ['index.html itself', '/index.html'],
    ['a dotfile', '/.secret'],
    ['a folder listing', '/assets/'],
  ])('%s is a real 404, never the page', async (_why, url) => {
    const res = await app.inject({ method: 'GET', url, headers: HTML });
    expect(res.statusCode).toBe(404);
    expect(res.body).not.toContain('csp-nonce');
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('a request that wants no HTML gets a 404, not the page', async () => {
    const res = await app.inject({ method: 'GET', url: '/game/123', headers: { accept: 'application/json' } });
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toBe('text/plain; charset=utf-8');
  });

  it('the API keeps its JSON 404, and its routes', async () => {
    const miss = await app.inject({ method: 'GET', url: '/api/nothing', headers: HTML });
    expect(miss.statusCode).toBe(404);
    expect(miss.json()).toEqual({ error: 'not_found', message: 'There is nothing at this address.' });
    const post = await app.inject({ method: 'POST', url: '/api/nothing', headers: { 'x-cassy-request': '1' } });
    expect(post.statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/api/health' })).statusCode).toBe(200);
  });

  it('a path climbing out of the build is refused', async () => {
    writeFileSync(join(top, 'outside.txt'), 'outside');
    for (const url of ['/..%2foutside.txt', '/%2e%2e/outside.txt', '/assets/..%2f..%2foutside.txt', '/m/..%2f..%2foutside.txt', '/avatars/..%2foutside.txt']) {
      const res = await app.inject({ method: 'GET', url, headers: HTML });
      expect([400, 403, 404], url).toContain(res.statusCode);
      expect(res.body).not.toContain('outside');
    }
  });
});

describe('the mobile app at /m/', () => {
  const app = siteApp({ webDist: web1, mobileDist: mobile1 });

  it('/m redirects to /m/', async () => {
    const res = await app.inject({ method: 'GET', url: '/m' });
    expect(res.statusCode).toBe(301);
    expect(res.headers.location).toBe('/m/');
  });

  it('its own page and fallback, with its own policy', async () => {
    for (const url of ['/m/', '/m/chat/12']) {
      const res = await app.inject({ method: 'GET', url, headers: HTML });
      expect(res.statusCode).toBe(200);
      expect(res.body).toContain('<title>Cassandra</title>');
      expect(res.headers['cache-control']).toBe('private, no-cache');
      expect(res.headers['content-security-policy']).toContain("script-src 'self'");
      // The app itself is never framed, not even by our own pages: no app inside its own frame.
      expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
      expect(res.headers['content-security-policy']).not.toContain('unsafe-inline');
    }
  });

  it('the mobile page gets a nonce, never inline styles', async () => {
    const withNonce = tree(join(top, 'mobile-nonce'), { 'index.html': '<meta name="csp-nonce" content="__CSP_NONCE__">' });
    const res = await siteApp({ mobileDist: withNonce }).inject({ method: 'GET', url: '/m/', headers: HTML });
    const nonce = /content="([^"]+)"/.exec(res.body)![1]!;
    expect(res.headers['content-security-policy']).toContain(`'nonce-${nonce}'`);
    expect(res.headers['content-security-policy']).not.toContain('unsafe-inline');
  });

  it('sw.js and the manifest are checked every time; hashed files kept a year', async () => {
    const sw = await app.inject({ method: 'GET', url: '/m/sw.js' });
    expect(sw.headers['cache-control']).toBe(NO_CACHE);
    expect(sw.headers['content-security-policy']).toBe("default-src 'self'; object-src 'none'");
    const manifest = await app.inject({ method: 'GET', url: '/m/manifest.webmanifest' });
    expect(manifest.statusCode).toBe(200);
    expect(manifest.headers['cache-control']).toBe(NO_CACHE);
    expect(manifest.headers['content-type']).toMatch(/^application\/manifest\+json/);
    for (const url of ['/m/assets/index-bbb222.js', '/m/workbox-bbb222.js']) {
      expect((await app.inject({ method: 'GET', url })).headers['cache-control']).toBe(IMMUTABLE);
    }
    expect((await app.inject({ method: 'GET', url: '/m/icon-192.png' })).headers['cache-control']).toBe(ONE_DAY);
  });

  it('a missing mobile file is a real 404', async () => {
    const res = await app.inject({ method: 'GET', url: '/m/nothing.js', headers: HTML });
    expect(res.statusCode).toBe(404);
  });
});

describe('avatars', () => {
  const app = siteApp({ webDist: web1 });

  it('serves our names, kept a year', async () => {
    const res = await app.inject({ method: 'GET', url: '/avatars/123-456789.webp' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['cache-control']).toBe(IMMUTABLE);
  });

  it.each(['/avatars/123-456789.webp.tmp', '/avatars/notes.txt', '/avatars/sub/124-1.webp', '/avatars/', '/avatars/nobody.webp'])(
    'never %s',
    async (url) => {
      expect((await app.inject({ method: 'GET', url, headers: HTML })).statusCode).toBe(404);
    },
  );
});

describe('start-up', () => {
  it('refuses to start when a build has no index.html', () => {
    const empty = mkdtempSync(join(top, 'empty-'));
    expect(() => siteApp({ webDist: empty })).toThrow(/index\.html is missing/);
  });

  it('with no build configured, every miss is the JSON 404 (development)', async () => {
    const app = buildApp({ logLevel: 'silent', trustProxy: false }, { auth: fakeAuth(), live: null });
    const res = await app.inject({ method: 'GET', url: '/game/123', headers: HTML });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ error: 'not_found' });
  });
});

describe('mixed versions during a deploy', () => {
  it('which files are versioned', () => {
    expect(isVersioned('assets/index-abc.js')).toBe(true);
    expect(isVersioned('workbox-1a2b3c4d.js')).toBe(true);
    expect(isVersioned('index.html')).toBe(false);
    expect(isVersioned('sw.js')).toBe(false);
    expect(isVersioned('images/x.png')).toBe(false);
  });

  it("an old copy serves the new version's files, and the new copy the old one's", async () => {
    const shared = join(top, 'shared-mixed');
    const oldApp = siteApp({ webDist: webBuild('old111'), mobileDist: mobileBuild('mold11'), sharedAssets: shared });
    await oldApp.ready();
    const newApp = siteApp({ webDist: webBuild('new222'), mobileDist: mobileBuild('mnew22'), sharedAssets: shared });
    await newApp.ready();
    for (const app of [oldApp, newApp]) {
      for (const url of ['/assets/index-old111.js', '/assets/index-new222.js', '/m/assets/index-mold11.js', '/m/workbox-mnew22.js']) {
        const res = await app.inject({ method: 'GET', url });
        expect(res.statusCode, url).toBe(200);
        expect(res.headers['cache-control']).toBe(IMMUTABLE);
      }
      // Each copy's page and non-versioned files are its own.
      expect((await app.inject({ method: 'GET', url: '/', headers: HTML })).statusCode).toBe(200);
    }
    expect(readdirSync(join(shared, 'web', 'assets')).sort()).toEqual([
      'index-new222.css',
      'index-new222.js',
      'index-old111.css',
      'index-old111.js',
    ]);
    expect(existsSync(join(shared, 'web', 'index.html'))).toBe(false);
    expect(existsSync(join(shared, 'm', 'sw.js'))).toBe(false);
    await oldApp.close();
    await newApp.close();
  });

  it('a file already there is kept as it is, and gets a new time', async () => {
    const shared = join(top, 'shared-keep');
    const dist = webBuild('keep11');
    const first = await addSharedAssets(shared, { dist, name: 'web' }, new Date('2026-01-01T00:00:00Z'));
    expect(first).toEqual({ added: 2, kept: 0 });
    writeFileSync(join(shared, 'web', 'assets', 'index-keep11.js'), 'already here');
    const again = await addSharedAssets(shared, { dist, name: 'web' }, new Date('2026-02-01T00:00:00Z'));
    expect(again).toEqual({ added: 0, kept: 2 });
    const target = join(shared, 'web', 'assets', 'index-keep11.js');
    expect(statSync(target).mtime.toISOString()).toBe('2026-02-01T00:00:00.000Z');
    expect(readdirSync(join(shared, 'web', 'assets')).some((n) => n.includes('.tmp-'))).toBe(false);
  });

  it(`the sweep deletes files no copy has marked for ${SHARED_ASSET_MAX_AGE_DAYS} days, and keeps the rest`, async () => {
    const shared = tree(join(top, 'shared-sweep'), {
      'web/assets/old.js': 'o',
      'web/assets/fresh.js': 'f',
      'm/workbox-old.js': 'o',
      'm/assets/x.js.tmp-abc': 'half',
    });
    const now = new Date('2026-12-25T12:00:00Z');
    const old = new Date(now.getTime() - (SHARED_ASSET_MAX_AGE_DAYS + 1) * 86_400_000);
    const recent = new Date(now.getTime() - (SHARED_ASSET_MAX_AGE_DAYS - 1) * 86_400_000);
    utimesSync(join(shared, 'web/assets/old.js'), old, old);
    utimesSync(join(shared, 'web/assets/fresh.js'), recent, recent);
    utimesSync(join(shared, 'm/workbox-old.js'), old, old);
    utimesSync(join(shared, 'm/assets/x.js.tmp-abc'), old, old);
    expect(await sweepSharedAssets(shared, now)).toBe(3);
    expect(existsSync(join(shared, 'web/assets/fresh.js'))).toBe(true);
    expect(existsSync(join(shared, 'web/assets/old.js'))).toBe(false);
    expect(await sweepSharedAssets(join(top, 'no-such-folder'), now)).toBe(0);
  });

  it('the jobs service sweeps the shared folder once a day, when it has one', async () => {
    expect(dailyTasks({}, null).map((t) => t.name)).toEqual(['stale_games', 'avatars', 'deleted_accounts', 'live_events_trim', 'stats']);
    const shared = tree(join(top, 'shared-daily'), { 'web/assets/old.js': 'o' });
    const old = new Date(Date.now() - (SHARED_ASSET_MAX_AGE_DAYS + 1) * 86_400_000);
    utimesSync(join(shared, 'web/assets/old.js'), old, old);
    const task = dailyTasks({ CASSY_WEB_ASSETS_DIR: shared }, null).find((t) => t.name === 'web_assets')!;
    expect(await task.run()).toBe('1 old shared asset files deleted');
  });
});
