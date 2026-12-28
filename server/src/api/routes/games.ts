// The front page, game lists, sign-ups, my games, active players and search
// (step 5.2; shapes and the list: cassy-shared/api games.ts). The rules are
// in SQL (src/games/lists.ts).
//
// Public: the front page, active people and the two searches. The searches
// are limited to 60 a minute per address (counted by each API copy;
// Cloudflare's rate rule stays in front).

import type { FastifyInstance } from 'fastify';
import {
  ActivePeople,
  Front,
  FrontMarker,
  GameHit,
  GameListItem,
  GameListQuery,
  ModeratedGame,
  MyGame,
  PlayerHit,
  PlayerSearchQuery,
  SearchQuery,
  Signup,
} from 'cassy-shared/api';
import { z } from 'zod';
import {
  activePeople,
  frontMarkers,
  frontPage,
  gameList,
  moderatedGames,
  myGames,
  searchGames,
  searchPlayers,
  signupList,
} from '../../games/lists.ts';
import { apiError } from '../errors.ts';
import { answer, query } from '../shapes.ts';

const login = { config: { login: true } } as const;
const open = { config: { public: true } } as const;

/** The most searches one address may make a minute, per API copy. */
export const SEARCHES_PER_MINUTE = 60;
const MINUTE_MS = 60_000;

/** At most `limit` calls a minute per key (a fixed one-minute window). */
export function minuteLimiter(limit: number, now: () => number = Date.now) {
  const windows = new Map<string, { start: number; count: number }>();
  return (key: string): number => {
    const at = now();
    let w = windows.get(key);
    if (!w || at - w.start >= MINUTE_MS) {
      w = { start: at, count: 0 };
      windows.set(key, w);
      if (windows.size > 10_000) {
        for (const [k, old] of windows) if (at - old.start >= MINUTE_MS) windows.delete(k);
      }
    }
    w.count += 1;
    // 0: go ahead; else the seconds until the window ends.
    return w.count > limit ? Math.ceil((w.start + MINUTE_MS - at) / 1000) : 0;
  };
}

/**
 * Registers the front page, game lists, sign-ups, my games, active people and the two searches.
 * @param api - The Fastify app; routes are registered under /api.
 * @param clock - The time in ms, for the search limit (tests pass their own).
 */
export function gameRoutes(api: FastifyInstance, clock: () => number = Date.now): void {
  api.get('/front', open, async () => answer(Front, await frontPage()));

  api.get('/front/markers', login, async (req) => answer(z.array(FrontMarker), await frontMarkers(req.auth)));

  api.get('/games', login, async (req) => {
    const { type } = query(req, GameListQuery, 'type is one of all, evil, good, other, in_progress or missing_info.');
    return answer(z.array(GameListItem), await gameList(req.auth, type));
  });

  api.get('/signups', login, async (req) => answer(z.array(Signup), await signupList(req.auth)));

  api.get('/games/mine', login, async (req) => answer(z.array(MyGame), await myGames(req.auth)));

  api.get('/me/games', login, async (req) => answer(z.array(ModeratedGame), await moderatedGames(req.auth)));

  api.get('/active', open, async (req) => answer(ActivePeople, await activePeople(req.auth)));

  const searchLimit = minuteLimiter(SEARCHES_PER_MINUTE, clock);
  const searching = { config: { public: true } } as const;
  for (const [path, run, shape, request] of [
    ['/search/players', searchPlayers, z.array(PlayerHit), PlayerSearchQuery],
    ['/search/games', searchGames, z.array(GameHit), SearchQuery],
  ] as const) {
    api.get(path, searching, async (req, reply) => {
      const wait = searchLimit(req.auth.ip ?? 'unknown');
      if (wait > 0) {
        void reply.header('Retry-After', String(wait));
        return reply.code(429).send(apiError('too_many', 'Too many searches. Please wait a minute.'));
      }
      const { q } = query(req, request, 'Search for 1 to 100 characters (q).');
      return answer(shape, await run(req.auth, q));
    });
  }
}
