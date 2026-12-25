// Asking for a password by BGG GeekMail (shapes: cassy-shared/api auth.ts;
// inventory: werewolf/signup.php and werewolf/admin/signup.php):
//   POST /api/password-request {name} → {name}: the GeekMail is on its way
// Anyone may ask (logged out too); the limits and the BGG check are in
// src/auth/passwordRequest.ts. The answers are the old page's messages.

import type { FastifyInstance } from 'fastify';
import { PasswordRequest, PasswordRequested } from 'cassy-shared/api';
import { requestPassword } from '../../auth/passwordRequest.ts';
import { minutesText } from '../../auth/limits.ts';
import type { UserChecker } from '../../bgg/user.ts';
import { apiError } from '../errors.ts';
import { answer, body } from '../shapes.ts';

/**
 * Registers POST /api/password-request: a new password by BGG GeekMail. Anyone may ask.
 * @param api - The Fastify app; routes are registered under /api.
 * @param checkUser - Looks a name up on BGG (tests pass a stand-in).
 */
export function passwordRequestRoutes(api: FastifyInstance, checkUser: UserChecker): void {
  api.post('/password-request', { config: { public: true } }, async (req, reply) => {
    const p = body(req, PasswordRequest, 'Send name: your BGG user name.');
    const user = req.auth.user;
    const outcome = await requestPassword(
      { name: p.name, ip: req.auth.ip, account: req.auth.account, userId: user?.id ?? null, skipLimits: !!user && user.level <= 2 },
      checkUser,
    );
    switch (outcome.status) {
      case 'queued':
        return answer(PasswordRequested, { name: outcome.name });
      case 'bad_name':
        return reply.code(400).send(apiError('bad_request', 'Type your BGG user name (up to 50 characters).'));
      case 'no_bgg_user':
        return reply
          .code(400)
          .send(apiError('no_bgg_user', "There's no BoardGameGeek user with that name. Please check the spelling of your BGG username."));
      case 'bgg_error':
        return reply.code(502).send(apiError('bgg_error', "We couldn't reach BoardGameGeek to check that name. Please try again in a few minutes."));
      case 'throttled_ip':
        void reply.header('Retry-After', String(outcome.wait * 60));
        return reply
          .code(429)
          .send(
            apiError('throttled', `There have been too many password requests from your connection. Please try again in ${minutesText(outcome.wait)}.`),
          );
      case 'throttled_name':
        void reply.header('Retry-After', String(outcome.wait * 60));
        return reply
          .code(429)
          .send(
            apiError(
              'throttled',
              `A password was sent to ${outcome.name}'s BGG GeekMail in the last hour. Please check your GeekMail, or try again in ${minutesText(outcome.wait)}.`,
            ),
          );
    }
  });
}
