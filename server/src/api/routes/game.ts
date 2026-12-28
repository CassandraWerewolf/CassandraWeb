// One game's page (step 5.3; shapes and the list: cassy-shared/api game.ts).
// Every endpoint needs a login, as the old pages did; the rules are in SQL
// (src/games/page.ts). An unknown game answers game_not_found (404).

import type { FastifyInstance } from 'fastify';
import {
  GameChatRoom,
  GamePosts,
  GamePostsQuery,
  GameSeats,
  GameSummary,
  GameTally,
  GameTallyQuery,
  GameVotes,
  ThreadGame,
  TimezoneChart,
} from 'cassy-shared/api';
import { z } from 'zod';
import { gameByThread, gameChatRooms, gamePosts, gameSeats, gameSummary, gameTimezoneChart, gameVotes, timezoneChart } from '../../games/page.ts';
import { gameTally } from '../../games/tally.ts';
import { answer, idParam, query } from '../shapes.ts';

const login = { config: { login: true } } as const;

/**
 * Registers one game's page endpoints (summary, seats, votes, posts, time zones, chat rooms) and GET /api/threads/:thread.
 * @param api - The Fastify app; routes are registered under /api.
 */
export function gamePageRoutes(api: FastifyInstance): void {
  // The game's summary along with its id, so a game page's first trip brings both.
  api.get('/threads/:thread', login, async (req) => {
    const { id } = await gameByThread(req.auth, idParam(req, 'thread'));
    return answer(ThreadGame, await gameSummary(req.auth, id));
  });

  api.get('/games/:id', login, async (req) => answer(GameSummary, await gameSummary(req.auth, idParam(req, 'id'))));

  api.get('/games/:id/seats', login, async (req) => answer(GameSeats, await gameSeats(req.auth, idParam(req, 'id'))));

  api.get('/games/:id/votes', login, async (req) => answer(GameVotes, await gameVotes(req.auth, idParam(req, 'id'))));

  api.get('/games/:id/tally', login, async (req) => {
    const game = idParam(req, 'id');
    const q = query(req, GameTallyQuery, 'by is votee or voter.');
    return answer(GameTally, await gameTally(req.auth, game, q.by));
  });

  api.get('/games/:id/posts', login, async (req) => {
    const game = idParam(req, 'id');
    const q = query(req, GamePostsQuery, 'who is all, players or a user id; after is an article id; limit is 1 to 100.');
    return answer(GamePosts, await gamePosts(req.auth, game, q));
  });

  api.get('/games/:id/timezones', login, async (req) => answer(TimezoneChart, await gameTimezoneChart(req.auth, idParam(req, 'id'))));

  api.get('/timezones', login, async (req) => answer(TimezoneChart, await timezoneChart(req.auth)));

  api.get('/games/:id/chat/rooms', login, async (req) =>
    answer(z.array(GameChatRoom), await gameChatRooms(req.auth, idParam(req, 'id'))),
  );
}
