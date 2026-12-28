// Writing to BGG as yourself (Todd, 2026-12-27; shapes and the list:
// cassy-shared/api bggSend.ts): a player's "I signed up" reply and a
// moderator's GeekMail to their game's players, with the person's own BGG
// password, used for the one request and never stored. Who may is decided
// in SQL; src/games/bggAsUser.ts finds the password and reads BGG's answer.
//
// At most 5 tries in 10 minutes per person (both writes together), so the
// form can't be used to guess a BGG password or to flood BGG.

import type { FastifyInstance, FastifyReply } from 'fastify';
import { BggPasswordSaved, GeekMailRecipients, GeekMailRecipientsQuery, GeekMailSend, GeekMailSent, SignupPost } from 'cassy-shared/api';
import { z } from 'zod';
import { bggHasSavedPassword } from '../../auth/bggCookie.ts';
import type { BggAsUser } from '../../bgg/asUser.ts';
import { BGG_SEND_MESSAGES as M, mailPlayers, mailRecipients, postSignupReply, TryLimit } from '../../games/bggAsUser.ts';
import { apiError } from '../errors.ts';
import { applyCookies } from '../session.ts';
import { answer, body, idParam, query } from '../shapes.ts';

const login = { config: { login: true, refusals: { not_allowed: 403 } } } as const;
const Ok = z.object({ ok: z.literal(true) });

/** Tries per person in {@link TRY_WINDOW_MS}. */
export const TRIES = 5;
/** The window {@link TRIES} counts in: 10 minutes. */
export const TRY_WINDOW_MS = 10 * 60_000;

/**
 * Registers the writes to BGG as yourself, and whether a BGG password is saved.
 * @param api - The Fastify app; routes are registered under /api.
 * @param bgg - The BGG writes (tests pass a stand-in).
 * @param key - The "Remember BGG password" key, or null: nothing is saved.
 * @param limit - The tries limit (tests pass their own clock).
 */
export function bggSendRoutes(api: FastifyInstance, bgg: BggAsUser, key: Buffer | null, limit = new TryLimit(TRIES, TRY_WINDOW_MS)): void {
  /** Counts a try; the seconds to wait when none is left, else 0 (sets Retry-After). */
  const wait = (uid: number, reply: FastifyReply): number => {
    const ms = limit.take(uid);
    if (ms > 0) void reply.header('Retry-After', String(Math.ceil(ms / 1000)));
    return ms;
  };

  // Whether this browser holds a BGG password saved for you (the forms' "saved" hint).
  api.get('/me/bgg-password', { config: { login: true } }, async (req) =>
    answer(BggPasswordSaved, { saved: bggHasSavedPassword(key, req.auth.user!.id, req.cookies) }),
  );

  // Your "I signed up" reply in the game's sign-up thread, posted on BGG as you.
  api.post('/games/:id/signup/post', login, async (req, reply) => {
    const game = idParam(req, 'id');
    const p = body(req, SignupPost, 'Send message (1 to 5,000 characters), and bggPassword unless one is saved.');
    if (wait(req.auth.user!.id, reply) > 0) return reply.code(429).send(apiError('too_many', M.too_many));
    const out = await postSignupReply(req.auth, game, p.message, { key, cookies: req.cookies, ...p }, bgg);
    applyCookies(reply, out.cookies);
    switch (out.result) {
      case 'sent': return answer(Ok, { ok: true });
      case 'bgg_password_needed': return reply.code(400).send(apiError('bgg_password_needed', M.bgg_password_needed));
      case 'bgg_login': return reply.code(400).send(apiError('bgg_login', M.bgg_login));
      case 'bgg_off': return reply.code(409).send(apiError('bgg_off', M.bgg_off));
      case 'bgg_not_allowed': return reply.code(409).send(apiError('bgg_not_allowed', M.bgg_not_allowed));
      case 'bgg_error': return reply.code(502).send(apiError('bgg_error', M.bgg_error));
      case 'bgg_unknown': return reply.code(502).send(apiError('bgg_unknown', M.bgg_unknown));
    }
  });

  // Who a moderator's GeekMail to the game's players goes to (?alive=1: the living only).
  api.get('/games/:id/geekmail/recipients', login, async (req) => {
    const q = query(req, GeekMailRecipientsQuery, 'alive is 0 or 1.');
    return answer(GeekMailRecipients, { names: await mailRecipients(req.auth, idParam(req, 'id'), q.alive === '1') });
  });

  // One GeekMail from a moderator, as themselves, to the game's players and its other moderators.
  api.post('/games/:id/geekmail', login, async (req, reply) => {
    const game = idParam(req, 'id');
    const p = body(req, GeekMailSend, 'Send subject (1 to 100 characters), message (1 to 10,000), aliveOnly, and bggPassword unless one is saved.');
    if (wait(req.auth.user!.id, reply) > 0) return reply.code(429).send(apiError('too_many', M.too_many));
    const out = await mailPlayers(req.auth, game, p, { key, cookies: req.cookies, ...p }, bgg);
    applyCookies(reply, out.cookies);
    if (out.sentTo === 0) return reply.code(409).send(apiError('no_recipients', M.no_recipients));
    switch (out.result) {
      case 'sent': return answer(GeekMailSent, { sentTo: out.sentTo });
      case 'bgg_password_needed': return reply.code(400).send(apiError('bgg_password_needed', M.bgg_password_needed));
      case 'bgg_login': return reply.code(400).send(apiError('bgg_login', M.bgg_login));
      case 'bgg_off': return reply.code(409).send(apiError('bgg_off', M.bgg_off));
      case 'bgg_not_allowed': return reply.code(409).send(apiError('bgg_not_allowed', M.bgg_not_allowed));
      case 'bgg_error': return reply.code(502).send(apiError('bgg_error', M.bgg_error));
      case 'bgg_unknown': return reply.code(502).send(apiError('bgg_unknown', M.bgg_unknown));
    }
  });
}
