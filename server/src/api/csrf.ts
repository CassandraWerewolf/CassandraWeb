// Stops other websites from making requests that change data as the
// logged-in user. Ported from werewolf/php/csrf.php (its API half).
//
// The login cookie is SameSite=Lax, so browsers already leave it off other
// sites' POSTs. This is the second line of defense, for every request but
// GET and HEAD (which never change data):
//   1. The browser's own labels must not say the request came from another
//      site: Sec-Fetch-Site must be same-origin or none (typed, bookmarked,
//      reloaded); without it, Origin, when sent, must be this site.
//   2. The request must carry "X-Cassy-Request: 1", which only the site's own
//      JavaScript sends. Another site can't add a custom header without CORS
//      permission, and this API never gives any.

import type { FastifyRequest } from 'fastify';

/**
 * Why a request was refused as cross-site: the browser said another site sent it, or the X-Cassy-Request header is missing.
 */
export type CsrfRefusal = 'cross-site request' | 'missing X-Cassy-Request';

/** Why this request must be refused, or null when it may go ahead. */
export function csrfRefusal(req: FastifyRequest): CsrfRefusal | null {
  if (req.method === 'GET' || req.method === 'HEAD') return null;
  if (isCrossSite(req)) return 'cross-site request';
  if (req.headers['x-cassy-request'] !== '1') return 'missing X-Cassy-Request';
  return null;
}

/** True when the browser says the request came from another site. */
export function isCrossSite(req: FastifyRequest): boolean {
  const site = req.headers['sec-fetch-site'];
  if (typeof site === 'string') return site !== 'same-origin' && site !== 'none';
  const origin = req.headers.origin;
  if (typeof origin === 'string') return origin !== `${req.protocol}://${req.host}`;
  return false; // an old browser or a script: the header check still applies
}
