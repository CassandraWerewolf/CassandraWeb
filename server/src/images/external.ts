// Outside images (plan "Outside images in chat and posts", Todd 2026-12-25):
// GIFs from Giphy and Tenor shown in posts and chat through our own address,
// so a browser never contacts those sites and the CSP keeps img-src 'self'.
//
//   https://media.giphy.com/media/abc/giphy.gif
//     is shown as  /ext/media.giphy.com/media/abc/giphy.gif.webp
//
// The server fetches the original from the listed hosts only, rebuilds it as
// an animated WebP at most 480 px wide (sharp, no metadata) and sends it back
// with a year's caching, so Cloudflare keeps it at the edge. Nothing is
// written to disk or kept in memory: nothing is stored on Cassandra's server.
import sharp from 'sharp';
import { bggFetch, SITE_USER_AGENT } from '../bgg/client.ts';

/** The address prefix outside images are served under. */
export const EXT_PREFIX = '/ext/';
/** The widest an outside image is sent, in pixels; smaller ones are not enlarged. */
export const EXT_MAX_WIDTH = 480;
/** The most bytes read from the outside host. */
export const EXT_MAX_BYTES = 15_000_000;
/** How long the outside host may take, in ms. */
export const EXT_TIMEOUT_MS = 10_000;
/** The most pixels in all frames together; a bigger picture isn't decoded. */
export const EXT_MAX_PIXELS = 40_000_000;
/** The most frames in an animation. */
export const EXT_MAX_FRAMES = 500;
/** The longest original path accepted, in characters. */
const MAX_PATH = 500;

/** The hosts whose pictures are shown: Giphy's and Tenor's image servers. */
const HOSTS = [/^media[0-9]?\.giphy\.com$/, /^i\.giphy\.com$/, /^media[0-9]?\.tenor\.com$/];
/** A picture path: plain characters only, no `..`, a picture ending. */
const PICTURE_PATH = /^(\/[A-Za-z0-9_~-][A-Za-z0-9._~-]*)+\.(gif|webp|png|jpe?g)$/i;
/** Only these are decoded: never SVG (which can reference other files), TIFF, HEIF and the rest. */
const READABLE = new Set(['gif', 'webp', 'png', 'jpeg']);

/**
 * Is this host on the list?
 *
 * @param host - a host name, lower case
 * @returns true for Giphy's and Tenor's image servers
 */
function listedHost(host: string): boolean {
  return HOSTS.some((h) => h.test(host));
}

/**
 * Our address for an outside picture, when its host and path are on the list.
 *
 * @param src - the picture's address as written in a post or chat line
 * @returns `/ext/<host><path>.webp`, or null: not https, not a listed host, not a picture path
 * @example extPath('https://media.giphy.com/media/abc/giphy.gif?cid=1') // '/ext/media.giphy.com/media/abc/giphy.gif.webp'
 */
export function extPath(src: string): string | null {
  let url: URL;
  try {
    url = new URL(src.trim());
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== 'https:' || url.port !== '' || url.username !== '' || !listedHost(host)) return null;
  if (url.pathname.length > MAX_PATH || !PICTURE_PATH.test(url.pathname)) return null;
  return `${EXT_PREFIX}${host}${url.pathname}.webp`; // the query (Giphy's ?cid=…) isn't needed
}

/**
 * The original address behind one of our `/ext/` addresses.
 *
 * @param path - the request path, without a query string
 * @returns the https address to fetch, or null: anything not made by {@link extPath}
 */
export function extSource(path: string): string | null {
  if (!path.startsWith(EXT_PREFIX) || !path.endsWith('.webp')) return null;
  const rest = path.slice(EXT_PREFIX.length, -'.webp'.length);
  const slash = rest.indexOf('/');
  if (slash <= 0) return null;
  const original = `https://${rest}`;
  return extPath(original) === path ? original : null;
}

/** Fetches an outside picture's bytes; tests give a fake fetch. */
export type ExtFetch = typeof fetch;

/**
 * Fetch an outside picture and rebuild it as WebP.
 *
 * @param source - the original address (from {@link extSource})
 * @param fetchImpl - the fetch to use (tests give a fake)
 * @returns the WebP bytes, or null: not found, too big, too slow, not a picture, too many pixels or frames
 * @remarks Sent with the site's public User-Agent (never BGG's), no cookies or Referer; no redirect is
 *   followed (bggFetch). Animated pictures stay animated.
 */
export async function extWebp(source: string, fetchImpl: ExtFetch = fetch): Promise<Buffer | null> {
  const answer = await bggFetch(source, { maxBytes: EXT_MAX_BYTES, timeoutMs: EXT_TIMEOUT_MS, fetch: fetchImpl, userAgent: SITE_USER_AGENT });
  if (!answer?.body) return null;
  try {
    const input = sharp(answer.body, { animated: true, limitInputPixels: EXT_MAX_PIXELS, failOn: 'error' });
    const meta = await input.metadata();
    if (!meta.format || !READABLE.has(meta.format) || (meta.pages ?? 1) > EXT_MAX_FRAMES) return null;
    return await input.resize({ width: EXT_MAX_WIDTH, withoutEnlargement: true }).webp({ quality: 75, effort: 2 }).toBuffer();
  } catch {
    return null;
  }
}

/**
 * At most `limit` jobs at once; the rest wait their turn.
 *
 * @param limit - how many may run together
 * @returns a function that runs a job when there's room
 */
export function concurrency(limit: number): <T>(job: () => Promise<T>) => Promise<T> {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async (job) => {
    if (running >= limit) await new Promise<void>((resolve) => waiting.push(resolve)); // handed a running slot
    else running += 1;
    try {
      return await job();
    } finally {
      const next = waiting.shift();
      if (next) next(); // the slot passes straight on, so no newcomer slips in between
      else running -= 1;
    }
  };
}

/**
 * Show each bare address of a listed picture in a cleaned chat line as the
 * picture, through our address and linking to the original (new chat lines
 * only; old lines stay as they are).
 *
 * @param html - a chat line after chatMarkup and the HTML cleaner
 * @returns the HTML with `<a href="original"><img src="/ext/…" alt="" loading="lazy"></a>` in place of each listed picture address
 * @remarks Runs after the cleaner, so typed `<img>` tags are still removed as
 *   before. Only text outside tags and outside links is changed. The inserted
 *   addresses are the ones {@link extPath} checked: https, a listed host, plain
 *   path characters, no query.
 * @example bareImages('look https://media.giphy.com/media/a/giphy.gif')
 *   // 'look <a href="https://media.giphy.com/media/a/giphy.gif" target="_blank" rel="noopener noreferrer"><img src="/ext/media.giphy.com/media/a/giphy.gif.webp" alt="" loading="lazy"></a>'
 */
export function bareImages(html: string): string {
  let inLink = 0;
  return html
    .split(/(<[^>]*>)/)
    .map((part, i) => {
      if (i % 2 === 1) {
        if (/^<a[\s>]/i.test(part)) inLink += 1;
        else if (/^<\/a\s*>/i.test(part)) inLink = Math.max(0, inLink - 1);
        return part;
      }
      if (inLink > 0) return part;
      return part.replace(/https:\/\/[^\s<"']+/g, (url) => {
        const path = extPath(url.replace(/&amp;/g, '&'));
        if (!path) return url;
        const original = `https://${path.slice(EXT_PREFIX.length, -'.webp'.length)}`;
        return `<a href="${original}" target="_blank" rel="noopener noreferrer"><img src="${path}" alt="" loading="lazy"></a>`;
      });
    })
    .join('');
}
