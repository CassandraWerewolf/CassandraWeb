// The one place a request's login is worked out (the auth hook), and the
// rules routes declare instead of checking logins themselves.
//
// For every /api request, once:
//   - refuse it if it's a cross-site write (csrf.ts);
//   - resolve the login cookie (or the old cookies) to a user (src/auth);
//   - a user blocked after logging in is logged out, as the old site does;
//   - choose the database account from the user's level: no endpoint chooses
//     its own;
//   - apply the route's rule: config.login (401 when logged out) or
//     config.maxLevel (403 above it; 1 = admins only, 2 = staff and admins).
//
// request.auth then holds the user, the account, the token and the IP.

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AuthUser, attemptLogin, deleteToken, logout, resolveSession } from '../auth/login.ts';
import { normalizeIp } from '../auth/limits.ts';
import type { CookieChange } from '../auth/cookies.ts';
import type { Token } from '../auth/tokens.ts';
import type { DbAccount } from '../db/callProc.ts';
import { csrfRefusal } from './csrf.ts';
import type { RefusalStatus } from './refusals.ts';
import { apiError } from './errors.ts';

/** Who a request comes from, as the auth hook worked it out: `request.auth` in every route. */
export interface RequestAuth {
  /** The logged-in user, or null (a blocked user is logged out first). */
  user: AuthUser | null;
  /** This browser's login token, when logged in. */
  token: Token | null;
  /** The database account this request runs as. */
  account: DbAccount;
  /** The visitor's IP (for the login limits), or null. */
  ip: string | null;
  /** The user was blocked after logging in, and was logged out by this request. */
  blocked: boolean;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: RequestAuth;
  }
  interface FastifyContextConfig {
    /** Only for logged-in users: 401 logged_out (or blocked) otherwise. */
    login?: boolean;
    /** Only for levels 1..maxLevel (implies login): 403 forbidden otherwise. */
    maxLevel?: 1 | 2 | 3;
    /** Open to anyone, logged out included. Every route declares login, maxLevel or public (app.ts checks). */
    public?: boolean;
    /** This route's own statuses for procedure refusals (refusals.ts), e.g. {not_allowed: 403}. */
    refusals?: Partial<Record<string, RefusalStatus>>;
  }
}

/** The login library, replaceable in tests. */
export interface AuthLib {
  resolveSession: typeof resolveSession;
  attemptLogin: typeof attemptLogin;
  logout: typeof logout;
  deleteToken: typeof deleteToken;
}

/**
 * The account a user's requests run as.
 *
 * @param user - the logged-in user, or null
 * @returns admin (level 1), staff (2), player (3), else guest (blocked users and visitors)
 */
export function accountFor(user: AuthUser | null): DbAccount {
  switch (user?.level) {
    case 1:
      return 'admin';
    case 2:
      return 'staff';
    case 3:
      return 'player';
    default:
      return 'guest';
  }
}

/** The sentences the auth hook answers with when it refuses a request. */
export const MESSAGES = {
  forbiddenCsrf: 'For your safety this request was not carried out.',
  loggedOut: 'Please log in.',
  blocked: 'This user has been blocked from the Cassandra site.',
  forbidden: "You don't have access to this.",
} as const;

/**
 * Sends the login library's cookie changes with the reply.
 *
 * @param reply - the answer
 * @param changes - the cookies to set or delete
 */
export function applyCookies(reply: FastifyReply, changes: readonly CookieChange[]): void {
  for (const c of changes) {
    const o = c.options;
    void reply.setCookie(c.name, c.value, {
      path: o.path,
      secure: o.secure,
      httpOnly: o.httpOnly,
      ...(o.sameSite ? { sameSite: o.sameSite } : {}),
      ...(o.domain ? { domain: o.domain } : {}),
      ...(o.maxAge !== undefined ? { maxAge: o.maxAge } : {}),
      // A deletion also carries a date in the past, for browsers without Max-Age.
      ...(o.maxAge === 0 ? { expires: new Date(0) } : {}),
    });
  }
}

/**
 * Adds the auth hook to every route of `api`: CSRF check, login, blocked users, and the route's access rule.
 *
 * @param api - the /api plugin
 * @param auth - the login library (tests give a fake)
 * @remarks The visitor's address comes from `req.clientIp` (src/web/hooks.ts).
 */
export function addSessionHook(api: FastifyInstance, auth: AuthLib): void {
  api.decorateRequest('auth', null as unknown as RequestAuth);

  api.addHook('onRequest', async (req, reply) => {
    const refusal = csrfRefusal(req);
    if (refusal) {
      req.log.warn({ csrf: refusal }, 'CSRF: refused');
      return reply.code(403).send(apiError('forbidden', MESSAGES.forbiddenCsrf));
    }

    const ip = normalizeIp(req.clientIp);
    const session = await auth.resolveSession(req.cookies, ip);
    let { user, token } = session;
    const changes = [...session.cookies];
    let blocked = false;
    if (user?.level === 0) {
      changes.push(...(await auth.logout(req.cookies, token)));
      user = null;
      token = null;
      blocked = true;
    }
    applyCookies(reply, changes);
    req.auth = { user, token, account: accountFor(user), ip, blocked };

    const { login, maxLevel } = req.routeOptions.config;
    if ((login || maxLevel) && !user) {
      return reply.code(401).send(blocked ? apiError('blocked', MESSAGES.blocked) : apiError('logged_out', MESSAGES.loggedOut));
    }
    if (maxLevel && user && user.level > maxLevel) {
      return reply.code(403).send(apiError('forbidden', MESSAGES.forbidden));
    }
    return undefined;
  });
}

/**
 * The login of a desktop page load (src/web/site.ts), so the page can carry GET /api/me's
 * answer and the app needn't make that trip first. Reads the cookie as the auth hook does
 * and sends its cookie changes (a renewed login) with the page.
 *
 * @param req - the page request
 * @param reply - its answer
 * @param auth - the login library
 * @returns the user; null when logged out; undefined for a blocked user, who isn't logged out
 *   here: the app then asks /api/me, which logs them out with the blocked message
 */
export async function pageLogin(req: FastifyRequest, reply: FastifyReply, auth: AuthLib): Promise<AuthUser | null | undefined> {
  const session = await auth.resolveSession(req.cookies, normalizeIp(req.clientIp));
  applyCookies(reply, session.cookies);
  if (!session.user) return null;
  return session.user.level === 0 ? undefined : session.user;
}
