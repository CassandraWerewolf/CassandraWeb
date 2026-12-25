// Moderator tools, part two (step 5.5b; shapes and the list: cassy-shared/api
// seats.ts): sign-up, seats, roles and replacements. Every one needs a
// login; who may do what is decided in SQL. A game and its seats are public
// to anyone logged in, so "you may not" answers 403 here, not 404.
//
// A moderator adding a name that has no account yet: BGG is asked first (no
// such user answers 400 no_bgg_user, BGG not answering 502 bgg_error, and
// nothing is saved either way); the account takes BGG's spelling.

import type { FastifyInstance } from 'fastify';
import { Changed, Handover, HolderAdd, NewId, NewSeat, RoleType, RolesAssign, SeatAdd, SeatFields, SeatsSet } from 'cassy-shared/api';
import { z } from 'zod';
import type { UserChecker } from '../../bgg/user.ts';
import {
  accountByName,
  addHolder,
  addSeat,
  assignRoles,
  confirmSignup,
  leaveSignup,
  removeSeat,
  replaceInSeat,
  roleTypes,
  setReplacementWanted,
  setSeats,
  signUp,
  undoHandover,
} from '../../games/seats.ts';
import { apiError } from '../errors.ts';
import { answer, body, idParam } from '../shapes.ts';

const tools = { config: { login: true, refusals: { not_allowed: 403 } } } as const;
const Ok = z.object({ ok: z.literal(true) });

const FIELDS_MESSAGE =
  'Send any of roleName, roleType (a role type id), team (Good, Evil, Other or null), result (Won, Lost or null), alias, aliasColor (#rrggbb), deathPhase (Day, Night or null), deathDay (0 to 999 or null) and modComment.';

/**
 * Registers the sign-up, seat, role and replacement endpoints.
 * @param api - The Fastify app; routes are registered under /api.
 * @param checkUser - Looks a new player's name up on BGG (tests pass a stand-in).
 */
export function seatRoutes(api: FastifyInstance, checkUser: UserChecker): void {
  api.post('/games/:id/signup', tools, async (req) => answer(NewId, await signUp(req.auth, idParam(req, 'id'))));

  api.put('/games/:id/signup/confirm', tools, async (req) => answer(Ok, await confirmSignup(req.auth, idParam(req, 'id'))));

  api.delete('/games/:id/signup', tools, async (req) => answer(Ok, await leaveSignup(req.auth, idParam(req, 'id'))));

  api.post('/games/:id/seats', tools, async (req, reply) => {
    const game = idParam(req, 'id');
    const p = body(req, SeatAdd, 'Send userId, or name (a BGG user name, 1 to 50 characters).');
    if ('userId' in p) return answer(NewSeat, await addSeat(req.auth, game, p));
    const account = await accountByName(req.auth, p.name);
    if (account) return answer(NewSeat, await addSeat(req.auth, game, { userId: account.id }));
    const bgg = await checkUser(p.name);
    if (bgg.kind === 'missing') {
      return reply.code(400).send(apiError('no_bgg_user', "There's no BGG user by that name. Only BGG users can play."));
    }
    if (bgg.kind === 'unknown') {
      return reply.code(502).send(apiError('bgg_error', "BGG couldn't be reached to check the name. Please try again later."));
    }
    return answer(NewSeat, await addSeat(req.auth, game, { name: bgg.name }));
  });

  api.delete('/games/:id/seats/:seat', tools, async (req) =>
    answer(Ok, await removeSeat(req.auth, idParam(req, 'id'), idParam(req, 'seat'))),
  );

  api.put('/games/:id/seats/:seat', tools, async (req) => {
    const game = idParam(req, 'id');
    const seat = idParam(req, 'seat');
    const f = body(req, SeatFields, FIELDS_MESSAGE);
    return answer(Ok, await setSeats(req.auth, game, [{ seat, ...f }]));
  });

  api.put('/games/:id/seats', tools, async (req) => {
    const game = idParam(req, 'id');
    const s = body(req, SeatsSet, `Send seats: 1 to 100 of {seat, …fields}. ${FIELDS_MESSAGE}`);
    return answer(Ok, await setSeats(req.auth, game, s.seats));
  });

  api.post('/games/:id/roles/assign', tools, async (req) => {
    const game = idParam(req, 'id');
    const r = body(req, RolesAssign, 'Send roles: 1 to 100 of {name (1 to 100 characters), hidden}, one per seat.');
    return answer(Ok, await assignRoles(req.auth, game, r));
  });

  api.post('/games/:id/seats/:seat/replacement', tools, async (req) =>
    answer(Changed, await setReplacementWanted(req.auth, idParam(req, 'id'), idParam(req, 'seat'), true)),
  );

  api.delete('/games/:id/seats/:seat/replacement', tools, async (req) =>
    answer(Changed, await setReplacementWanted(req.auth, idParam(req, 'id'), idParam(req, 'seat'), false)),
  );

  api.post('/games/:id/seats/:seat/replace', tools, async (req) =>
    answer(Handover, await replaceInSeat(req.auth, idParam(req, 'id'), idParam(req, 'seat'))),
  );

  api.post('/games/:id/seats/:seat/holders', tools, async (req) => {
    const game = idParam(req, 'id');
    const seat = idParam(req, 'seat');
    const h = body(req, HolderAdd, 'Send userId, period (Day or Night) and number (0 to 999): when the replacement came in.');
    return answer(Handover, await addHolder(req.auth, game, seat, h));
  });

  api.delete('/games/:id/seats/:seat/holders/latest', tools, async (req) =>
    answer(Ok, await undoHandover(req.auth, idParam(req, 'id'), idParam(req, 'seat'))),
  );

  api.get('/role-types', { config: { login: true } }, async (req) => answer(z.array(RoleType), await roleTypes(req.auth)));
}
