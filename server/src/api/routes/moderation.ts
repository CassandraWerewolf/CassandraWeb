// Moderator tools, part one (step 5.5a; shapes and the list: cassy-shared/api
// moderation.ts). Every one needs a login; closing a game needs level 1.
// Who may change which game is decided in SQL. A game is public to anyone
// logged in, so "you may not" answers 403 here, not 404.
//
// A thread id is looked up on BGG before it is saved (the old pages posted in
// the thread to find out): no such thread answers 400 bad_thread, BGG not
// answering 502 bgg_error (as the avatar refresh), and nothing is saved either way.

import type { FastifyInstance, FastifyReply } from 'fastify';
import {
  GameCreate,
  GameDates,
  GameDeadlines,
  GameDetails,
  GameEdit,
  GameModerators,
  GameSchedule,
  GameSettings,
  GameStatusChange,
  GameWinner,
  NewId,
  SubthreadAdd,
  VoteCounter,
} from 'cassy-shared/api';
import { z } from 'zod';
import type { ThreadChecker } from '../../bgg/thread.ts';
import {
  addSubthread,
  cancelGame,
  closeGame,
  createGame,
  deleteGame,
  deleteSubthread,
  gameEdit,
  openSignup,
  scheduleGame,
  setDates,
  setDeadlines,
  setDetails,
  setModerators,
  setSchedule,
  setSettings,
  setStatus,
  recountVotes,
  setVoteCounter,
  setWinner,
} from '../../games/moderation.ts';
import { apiError } from '../errors.ts';
import { answer, body, idParam } from '../shapes.ts';

const tools = { config: { login: true, refusals: { not_allowed: 403 } } } as const;
const Ok = z.object({ ok: z.literal(true) });

const DEADLINES_MESSAGE = 'Send speed Standard with dusk and dawn ("18:00" or null), or Fast with dayMinutes and nightMinutes.';
const CREATE_MESSAGE =
  'Send title (1 to 200 characters), threadId, description (or null), startsWhenFull, start (a UTC time, or null when it starts when full), approxLength, maxPlayers (or null), complexity and deadlines. ' +
  DEADLINES_MESSAGE;

/** Looks the thread up on BGG; answers the request itself (and returns false) unless it's there. */
async function threadFound(check: ThreadChecker, threadId: number, reply: FastifyReply): Promise<boolean> {
  const found = await check(threadId);
  if (found === 'found') return true;
  if (found === 'missing') {
    void reply.code(400).send(apiError('bad_thread', "There's no BGG thread with that number."));
  } else {
    void reply.code(502).send(apiError('bgg_error', "BGG couldn't be reached to check the thread. Please try again later."));
  }
  return false;
}

/**
 * Registers the moderator tools for a game's life and settings (create, schedule, open, cancel, delete, details, dates, deadlines, status, close, winner, moderators, sub-threads, settings, vote counter and its recount).
 * @param api - The Fastify app; routes are registered under /api.
 * @param checkThread - Looks a thread id up on BGG before it is saved (tests pass a stand-in).
 */
export function moderationRoutes(api: FastifyInstance, checkThread: ThreadChecker): void {
  api.post('/games', tools, async (req, reply) => {
    const g = body(req, GameCreate, CREATE_MESSAGE);
    if (!(await threadFound(checkThread, g.threadId, reply))) return reply;
    return answer(NewId, await createGame(req.auth, g));
  });

  api.post('/games/scheduled', tools, async (req) => {
    const g = body(req, GameSchedule, 'Send title (1 to 200 characters), start (a UTC time), description (or null) and approxLength (or null).');
    return answer(NewId, await scheduleGame(req.auth, g));
  });

  api.get('/games/:id/edit', tools, async (req) => answer(GameEdit, await gameEdit(req.auth, idParam(req, 'id'))));

  api.put('/games/:id/schedule', tools, async (req) => {
    const game = idParam(req, 'id');
    const g = body(req, GameSchedule, 'Send title (1 to 200 characters), start (a UTC time), description (or null) and approxLength (or null).');
    return answer(Ok, await setSchedule(req.auth, game, g));
  });

  api.post('/games/:id/signup-open', tools, async (req, reply) => {
    const game = idParam(req, 'id');
    const g = body(req, GameCreate, CREATE_MESSAGE);
    if (!(await threadFound(checkThread, g.threadId, reply))) return reply;
    return answer(Ok, await openSignup(req.auth, game, g));
  });

  api.post('/games/:id/cancel', tools, async (req) =>
    answer(z.object({ canceled: z.boolean() }), await cancelGame(req.auth, idParam(req, 'id'))),
  );

  api.delete('/games/:id', tools, async (req) => answer(z.object({ deleted: z.number() }), await deleteGame(req.auth, idParam(req, 'id'))));

  api.put('/games/:id/details', tools, async (req, reply) => {
    const game = idParam(req, 'id');
    const d = body(req, GameDetails, 'Send at least one of title, description, threadId, maxPlayers and complexity.');
    if (d.threadId !== undefined && !(await threadFound(checkThread, d.threadId, reply))) return reply;
    return answer(Ok, await setDetails(req.auth, game, d));
  });

  api.put('/games/:id/dates', tools, async (req) => {
    const game = idParam(req, 'id');
    const d = body(req, GameDates, 'Send start and end (UTC times, or null) and startsWhenFull.');
    return answer(Ok, await setDates(req.auth, game, d));
  });

  api.put('/games/:id/deadlines', tools, async (req) => {
    const game = idParam(req, 'id');
    return answer(Ok, await setDeadlines(req.auth, game, body(req, GameDeadlines, DEADLINES_MESSAGE)));
  });

  api.put('/games/:id/status', tools, async (req) => {
    const game = idParam(req, 'id');
    const s = body(req, GameStatusChange, 'Send status (Sign-up, In Progress or Finished), phase (day or night) and day.');
    return answer(Ok, await setStatus(req.auth, game, s));
  });

  api.post('/games/:id/close', { config: { maxLevel: 1 } }, async (req) => answer(Ok, await closeGame(req.auth, idParam(req, 'id'))));

  api.put('/games/:id/winner', tools, async (req) => {
    const game = idParam(req, 'id');
    const w = body(req, GameWinner, 'Send winner: Evil, Good, Other or null.');
    return answer(Ok, await setWinner(req.auth, game, w.winner));
  });

  api.put('/games/:id/moderators', tools, async (req) => {
    const game = idParam(req, 'id');
    const m = body(req, GameModerators, 'Send userIds: 1 to 20 player ids.');
    return answer(Ok, await setModerators(req.auth, game, m.userIds));
  });

  api.post('/games/:id/subthreads', tools, async (req, reply) => {
    const game = idParam(req, 'id');
    const s = body(req, SubthreadAdd, "Send the sub-thread's threadId.");
    if (!(await threadFound(checkThread, s.threadId, reply))) return reply;
    return answer(NewId, await addSubthread(req.auth, game, s.threadId));
  });

  api.delete('/games/:id/subthreads/:sub', tools, async (req) =>
    answer(Ok, await deleteSubthread(req.auth, idParam(req, 'id'), idParam(req, 'sub'))),
  );

  api.put('/games/:id/settings', tools, async (req) => {
    const game = idParam(req, 'id');
    const s = body(req, GameSettings, 'Send aliasDisplay (None, Private or Public), voteByAlias, physByAlias, missingHours (or null) and dawnChatReset.');
    return answer(Ok, await setSettings(req.auth, game, s));
  });

  api.put('/games/:id/vote-counter', tools, async (req) => {
    const game = idParam(req, 'id');
    const v = body(req, VoteCounter, 'Send mode (No, lhv or lhlv), nightfall and noKill.');
    return answer(Ok, await setVoteCounter(req.auth, game, v));
  });

  // "Force vote tally post": the collector's next round reads the thread and posts the tally.
  api.post('/games/:id/vote-counter/recount', tools, async (req) => answer(Ok, await recountVotes(req.auth, idParam(req, 'id'))));
}
