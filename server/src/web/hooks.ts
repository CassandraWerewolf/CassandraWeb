// The app-wide request hooks (phase 9, plan "Serving without nginx"): with no
// proxy in front, Fastify itself picks the visitor's address, refuses other
// site names, sets every security header and writes the access log.
//
//   onRequest  1. the visitor's address (src/web/net.ts realIp) → req.clientIp
//              2. the Host guard: 400 for a site name we don't serve
//   onSend     the one headers hook: nosniff, Referrer-Policy and
//              Permissions-Policy on everything; a locked-down CSP and
//              no-store unless the route set its own (pages, files)
//   onResponse one log line per request (but the container's own health
//              checks): time, duration, host, user id,
//              method, path, status, address, country, browser name (the
//              User-Agent, capped). Never the query string, a cookie or any
//              other header (tokens travel there).

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { apiError } from '../api/errors.ts';
import { hostAllowed, realIp, trustedNets } from './net.ts';

declare module 'fastify' {
  interface FastifyRequest {
    /** The visitor's address: CF-Connecting-IP from the tunnel network, else the socket's (src/web/net.ts). */
    clientIp: string;
  }
}

/** Where browser features no page here uses are switched off. */
export const PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=(), payment=()';

/** The referrer other sites see: our origin only, never a path (game or room ids). */
export const REFERRER_POLICY = 'strict-origin-when-cross-origin';

/** The policy for anything that isn't a page: nothing in it may run, load or be framed. */
export const LOCKED_CSP = "default-src 'none'; frame-ancestors 'none'";

/** The most characters of a User-Agent the access log keeps. */
export const UA_MAX = 300;

/** What the hooks need from the app's settings. */
export interface HookOptions {
  /** The tunnel network's ranges (CASSY_TRUST_PROXY), or false: the socket address only. */
  trustProxy: false | string;
  /** The site names served, or null for any (development and tests). */
  allowedHosts: readonly string[] | null;
}

/**
 * The address path of a request URL, without its query string.
 *
 * @param url - the raw request URL (`/api/x?y=1`)
 * @returns the path (`/api/x`)
 */
export function pathOf(url: string): string {
  const q = url.indexOf('?');
  return q === -1 ? url : url.slice(0, q);
}

/**
 * Is this the health check, which Docker and the deploy call by the container's own address?
 *
 * @param req - the request
 * @returns true for GET or HEAD /api/health
 */
function isHealthCheck(req: FastifyRequest): boolean {
  return (req.method === 'GET' || req.method === 'HEAD') && pathOf(req.url) === '/api/health';
}

/**
 * Is this the container's own health check (Docker's HEALTHCHECK, every 30 s), which the
 * access log leaves out? The deploy's and anyone else's still get a line.
 *
 * @param req - the request
 * @returns true for GET or HEAD /api/health from the container itself (127.0.0.1 or ::1)
 */
function isOwnHealthCheck(req: FastifyRequest): boolean {
  const from = req.socket.remoteAddress;
  return isHealthCheck(req) && (from === '127.0.0.1' || from === '::1' || from === '::ffff:127.0.0.1');
}

/**
 * Add the app-wide hooks. Call before any route or plugin is registered, so they run first.
 *
 * @param app - the root app
 * @param options - the trusted tunnel ranges and the allowed site names
 * @throws Error when the tunnel ranges are malformed
 */
export function addSiteHooks(app: FastifyInstance, options: HookOptions): void {
  const trusted = trustedNets(options.trustProxy);
  app.decorateRequest('clientIp', '');

  app.addHook('onRequest', async (req, reply) => {
    req.clientIp = realIp(req.socket.remoteAddress, req.headers['cf-connecting-ip'], trusted);
    if (options.allowedHosts && !isHealthCheck(req) && !hostAllowed(req.headers.host, options.allowedHosts)) {
      return reply.code(400).send(apiError('bad_host', 'This server does not answer for that site name.'));
    }
  });

  app.addHook('onSend', async (_req, reply) => {
    setSecurityHeaders(reply);
  });

  app.addHook('onResponse', async (req, reply) => {
    if (isOwnHealthCheck(req)) return;
    req.log.info(accessLine(req, reply), 'request');
  });
}

/**
 * The headers every answer carries; the CSP and caching only when the route set none.
 *
 * @param reply - the answer about to be sent
 * @remarks Pages set their own CSP (with the nonce, src/web/page.ts) and files their
 *   own caching (src/web/site.ts). API answers get the locked CSP and no-store.
 */
export function setSecurityHeaders(reply: FastifyReply): void {
  void reply.header('X-Content-Type-Options', 'nosniff');
  void reply.header('Referrer-Policy', REFERRER_POLICY);
  void reply.header('Permissions-Policy', PERMISSIONS_POLICY);
  if (!reply.hasHeader('content-security-policy')) void reply.header('Content-Security-Policy', LOCKED_CSP);
  if (!reply.hasHeader('cache-control')) void reply.header('Cache-Control', 'no-store');
}

/** One access-log line's fields. */
export interface AccessLine {
  /** Milliseconds from the request's start to the answer's end, to 0.1 ms. */
  ms: number;
  /** The Host header as sent. */
  host: string | null;
  /** The logged-in user's id, or null. */
  uid: number | null;
  /** The request method. */
  method: string;
  /** The address path, without the query string. */
  path: string;
  /** The answer's status code. */
  status: number;
  /** The visitor's address (see {@link realIp}). */
  ip: string;
  /** Cloudflare's two-letter country for the visitor, or null. */
  country: string | null;
  /** The browser name (User-Agent header), cut to {@link UA_MAX} characters, or null when none was sent. */
  ua: string | null;
}

/**
 * The access-log fields for a finished request.
 *
 * @param req - the request
 * @param reply - its answer
 * @returns the fields; the log adds the time
 */
export function accessLine(req: FastifyRequest, reply: FastifyReply): AccessLine {
  const country = req.headers['cf-ipcountry'];
  const ua = req.headers['user-agent'];
  const auth = (req as { auth?: { user?: { id: number } | null } | null }).auth;
  return {
    ms: Math.round(reply.elapsedTime * 10) / 10,
    host: req.headers.host ?? null,
    uid: auth?.user?.id ?? null,
    method: req.method,
    path: pathOf(req.url),
    status: reply.statusCode,
    ip: req.clientIp,
    country: typeof country === 'string' && /^[A-Z0-9]{2}$/.test(country) ? country : null,
    ua: typeof ua === 'string' && ua !== '' ? ua.slice(0, UA_MAX) : null,
  };
}
