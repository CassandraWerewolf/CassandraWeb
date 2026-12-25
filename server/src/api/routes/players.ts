// Players and their pages (step 5.4a; shapes and the list: cassy-shared/api
// players.ts). Logged in, as the old pages, except the ranks (public, as
// show_ranks.php); adding a Wolf of the Week is for levels 1-2. Whose
// profile or comment you may write is decided in SQL: always your own.

import type { FastifyInstance } from 'fastify';
import {
  CommentInput,
  GameModerated,
  GamesPlayed,
  ModeratorCommentInput,
  PasswordChange,
  PlayedGame,
  PlayedWith,
  PlayedWithQuery,
  PlayerRef,
  PlayerSummary,
  Profile,
  ProfileInput,
  Ranks,
  WolfyAward,
  WotwInput,
  WotwWeek,
} from 'cassy-shared/api';
import { z } from 'zod';
import { minutesText } from '../../auth/limits.ts';
import { changeOwnPassword, type UserAccount } from '../../auth/login.ts';
import {
  addWolfOfTheWeek,
  playedTogether,
  playedWith,
  playerByName,
  playerGamesModerated,
  playerGamesPlayed,
  playerProfile,
  playerSummary,
  ranks,
  saveGameComment,
  saveModeratorComment,
  saveProfile,
  wolfyAwards,
  wolvesOfTheWeek,
} from '../../players/pages.ts';
import { apiError } from '../errors.ts';
import { applyCookies } from '../session.ts';
import { answer, body, BadRequest, idParam, query } from '../shapes.ts';

const login = { config: { login: true } } as const;
const Ok = z.object({ ok: z.literal(true) });

/**
 * Registers the player page endpoints (stats, games, played-with, profiles, password, comments, ranks, Wolfys, Wolf of the Week).
 * @param api - The Fastify app; routes are registered under /api.
 */
export function playerRoutes(api: FastifyInstance): void {
  api.get('/players/by-name/:name', login, async (req) => {
    const name = (req.params as { name?: string }).name ?? '';
    if (name === '' || [...name].length > 50) throw new BadRequest('A player name is 1 to 50 characters.');
    return answer(PlayerRef, await playerByName(req.auth, name));
  });

  api.get('/players/:id', login, async (req) => answer(PlayerSummary, await playerSummary(req.auth, idParam(req, 'id'))));

  api.get('/players/:id/games-played', login, async (req) =>
    answer(GamesPlayed, await playerGamesPlayed(req.auth, idParam(req, 'id'))),
  );

  api.get('/players/:id/games-moderated', login, async (req) =>
    answer(z.array(GameModerated), await playerGamesModerated(req.auth, idParam(req, 'id'))),
  );

  api.get('/players/:id/played-with', login, async (req) => {
    const player = idParam(req, 'id');
    const q = query(req, PlayedWithQuery, 'with is another player id, or left out.');
    if (q.with !== undefined) return answer(z.array(PlayedGame), await playedTogether(req.auth, player, q.with));
    return answer(z.array(PlayedWith), await playedWith(req.auth, player));
  });

  api.get('/players/:id/profile', login, async (req) => answer(Profile, await playerProfile(req.auth, idParam(req, 'id'))));

  api.put('/me/profile', login, async (req) => {
    const profile = body(req, ProfileInput, 'Send every profile field (null for none); texts up to 2,000 characters.');
    return answer(Profile, await saveProfile(req.auth, profile));
  });

  api.put('/me/password', login, async (req, reply) => {
    const change = body(req, PasswordChange, 'Send your current password and the new one.');
    const user = req.auth.user!;
    const result = await changeOwnPassword(req.auth.account as UserAccount, user.id, change.current, change.new, req.auth.token, req.auth.ip);
    switch (result.status) {
      case 'rejected':
        return reply.code(400).send(apiError('bad_password', result.problem));
      case 'wrong':
        return reply.code(403).send(apiError('wrong_password', 'Your current password is wrong, please try again.'));
      case 'throttled':
        void reply.header('Retry-After', String(result.wait * 60));
        return reply
          .code(429)
          .send(apiError('throttled', `Too many failed logins. Please wait ${minutesText(result.wait)} and try again.`));
      case 'ok':
        applyCookies(reply, result.cookies);
        return answer(Ok, { ok: true });
    }
  });

  api.put('/games/:id/comment', login, async (req) => {
    const game = idParam(req, 'id');
    const input = body(req, CommentInput, 'Send text (up to 2,000 characters), and seat when you held two.');
    return answer(z.object({ seatId: z.number() }), await saveGameComment(req.auth, game, input));
  });

  api.put('/games/:id/moderator-comment', login, async (req) => {
    const game = idParam(req, 'id');
    const input = body(req, ModeratorCommentInput, 'Send text, up to 2,000 characters.');
    return answer(Ok, await saveModeratorComment(req.auth, game, input.text));
  });

  api.get('/ranks', { config: { public: true } }, async (req) => answer(Ranks, await ranks(req.auth)));

  api.get('/wolfys', login, async (req) => answer(z.array(WolfyAward), await wolfyAwards(req.auth)));

  api.get('/wotw', login, async (req) => answer(z.array(WotwWeek), await wolvesOfTheWeek(req.auth)));

  api.post('/wotw', { config: { maxLevel: 2 } }, async (req) => {
    const input = body(req, WotwInput, 'Send the player id, the week number, the start date (or null) and the thread id.');
    return answer(z.object({ id: z.number() }), await addWolfOfTheWeek(req.auth, input));
  });
}
