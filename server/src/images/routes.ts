// GET /ext/<host>/<path>.webp: an outside picture, rebuilt (src/images/external.ts).
// Outside /api, so Cloudflare caches it (a year, immutable); refusals and
// failures are plain 404s that nobody caches.
import type { FastifyInstance } from 'fastify';
import { minuteLimiter } from '../api/routes/games.ts';
import { pathOf } from '../web/hooks.ts';
import { IMMUTABLE } from '../web/site.ts';
import { concurrency, extSource, extWebp, type ExtFetch } from './external.ts';

/** Pictures one address may have fetched and rebuilt in a minute (Cloudflare's copies never reach us). */
export const EXT_PER_MINUTE = 60;
/** Pictures rebuilt at once by one API copy. */
export const EXT_AT_ONCE = 4;

/** Settings for the route; tests give a fake fetch and clock. */
export interface ExtRouteOptions {
  /** The fetch for the outside hosts. */
  fetch?: ExtFetch;
  /** The time in ms, for the per-address limit. */
  clock?: () => number;
}

/**
 * Add GET (and HEAD) /ext/*.
 *
 * @param app - the root app
 * @param options - a fake fetch and clock for tests
 */
export function extRoutes(app: FastifyInstance, options: ExtRouteOptions = {}): void {
  const perAddress = minuteLimiter(EXT_PER_MINUTE, options.clock);
  const oneAtATime = concurrency(EXT_AT_ONCE);
  app.get('/ext/*', async (req, reply) => {
    const source = extSource(pathOf(req.url));
    if (!source) return reply.code(404).type('text/plain; charset=utf-8').send('Not found\n');
    const wait = perAddress(req.clientIp || 'unknown');
    if (wait > 0) {
      return reply.code(429).header('Retry-After', String(wait)).type('text/plain; charset=utf-8').send('Too many pictures; try again shortly.\n');
    }
    const webp = await oneAtATime(() => extWebp(source, options.fetch));
    if (!webp) return reply.code(404).type('text/plain; charset=utf-8').send('Not found\n');
    return reply.header('Cache-Control', IMMUTABLE).type('image/webp').send(webp);
  });
}
