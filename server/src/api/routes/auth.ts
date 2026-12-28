// Logging in and out, and who is logged in (shared/src/api/auth.ts):
//   POST /api/login   {name, password, remember} → the user, and the login cookie
//   POST /api/logout  → 204; works when already logged out
//   GET  /api/me      → the user; 401 logged_out or blocked
// The answers and messages are the old site's (werewolf/api/login.php).

import type { FastifyInstance } from 'fastify';
import { LoginRequest, Me } from 'cassy-shared/api';
import type { AuthUser } from '../../auth/login.ts';
import { minutesText } from '../../auth/limits.ts';
import { avatarUrl } from '../../avatars/names.ts';
import { apiError } from '../errors.ts';
import { accountFor, applyCookies, type AuthLib, MESSAGES } from '../session.ts';

/**
 * The logged-in user as GET /api/me answers it, the avatar as a link on our site.
 *
 * @param user - the logged-in user
 * @returns the answer's shape
 */
export function me(user: AuthUser): Me {
  return Me.parse({
    id: user.id,
    name: user.name,
    level: user.level,
    avatar: avatarUrl(user.avatar ?? null),
    passwordBreached: user.password_breached === true,
  });
}

/**
 * Registers POST /api/login, POST /api/logout and GET /api/me.
 * @param api - The Fastify app; routes are registered under /api.
 * @param auth - The login library (password checks, tokens and cookies).
 */
export function authRoutes(api: FastifyInstance, auth: AuthLib): void {
  // Logs in with a BGG user name and the site password; sets the login cookie.
  api.post('/login', { config: { public: true } }, async (req, reply) => {
    const body = LoginRequest.safeParse(req.body);
    if (!body.success) {
      return reply.code(400).send(apiError('bad_request', 'Send a user name, a password and remember (true or false).'));
    }
    const result = await auth.attemptLogin({ ...body.data, ip: req.auth.ip });
    switch (result.status) {
      case 'bad_credentials':
        return reply.code(401).send(apiError('bad_credentials', "That user name and password don't match."));
      case 'blocked':
        return reply.code(403).send(apiError('blocked', MESSAGES.blocked));
      case 'throttled':
        void reply.header('Retry-After', String(result.wait * 60));
        return reply
          .code(429)
          .send(apiError('throttled', `Too many failed logins. Please wait ${minutesText(result.wait)} and try again.`));
      case 'ok':
        // Logging in again replaces this browser's old login.
        if (req.auth.token) await auth.deleteToken(req.auth.token);
        applyCookies(reply, result.cookies);
        req.auth = { ...req.auth, user: result.user, token: result.token, account: accountFor(result.user), blocked: false };
        return me(result.user);
    }
  });

  // Logs out this browser (204, also when already logged out).
  api.post('/logout', { config: { public: true } }, async (req, reply) => {
    applyCookies(reply, await auth.logout(req.cookies, req.auth.token));
    return reply.code(204).send();
  });

  // Who is logged in.
  api.get('/me', { config: { login: true } }, async (req) => me(req.auth.user!));
}
