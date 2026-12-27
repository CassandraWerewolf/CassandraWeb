// Moderator tools, part two (step 5.5b): sign-up, seats, roles and
// replacements. Each change is one procedure; who may make it is decided in
// SQL. Node checks a new player's name on BGG, cleans the moderator's
// comment, and shuffles roles.

import { randomInt } from 'node:crypto';
import type { HolderAdd, RoleType, RolesAssign, SeatFields, SeatsSet } from 'cassy-shared/api';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { callProc } from '../db/callProc.ts';
import { PermissionDenied } from '../permissions.ts';
import { cleanedText } from '../players/pages.ts';

type Ok = { ok: true };
const OK: Ok = { ok: true };

/**
 * The logged-in user's id.
 * @throws PermissionDenied when logged out.
 */
function requireUser(auth: RequestAuth): number {
  if (!auth.user) throw new PermissionDenied('Log in to see this.');
  return auth.user.id;
}

const idRow = z.object({ id: z.coerce.number() });

/** A fresh, evenly shuffled copy (Fisher–Yates with a secure random source). */
export function shuffled<T>(items: readonly T[], pick: (max: number) => number = randomInt): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

// The fields as the routes hand them over (checked, text trimmed).
type FieldsInput = z.output<typeof SeatFields>;
type SeatsInput = z.output<typeof SeatsSet>;
type RolesInput = z.output<typeof RolesAssign>;

/** One seat's change as game_seats_set takes it: only the fields sent; the comment cleaned. */
export function seatChange(seat: number, f: FieldsInput): Record<string, unknown> {
  const out: Record<string, unknown> = { seat };
  for (const [key, value] of Object.entries(f)) {
    if (value === undefined || key === 'seat') continue;
    out[key] = key === 'modComment' ? cleanedText(value as string | null) : value;
  }
  return out;
}

/**
 * Joins a game in Sign-up: a new seat for the logged-in user (signup_join).
 * @returns The new seat's id.
 */
export async function signUp(auth: RequestAuth, gameId: number): Promise<{ id: number }> {
  const rows = await callProc(auth.account, 'signup_join', [requireUser(auth), gameId]);
  return idRow.parse(rows[0]);
}

/** Confirms the logged-in user is still coming (signup_confirm). */
export async function confirmSignup(auth: RequestAuth, gameId: number): Promise<Ok> {
  await callProc(auth.account, 'signup_confirm', [requireUser(auth), gameId]);
  return OK;
}

/** Leaves a game in Sign-up (signup_leave). */
export async function leaveSignup(auth: RequestAuth, gameId: number): Promise<Ok> {
  await callProc(auth.account, 'signup_leave', [requireUser(auth), gameId]);
  return OK;
}

/** Adds an existing account (userId) or a new one by name (already checked on BGG, in BGG's spelling). */
export async function addSeat(auth: RequestAuth, gameId: number, player: { userId: number } | { name: string }): Promise<{ id: number; userId: number }> {
  const rows = await callProc(auth.account, 'game_seat_add', [
    requireUser(auth),
    gameId,
    'userId' in player ? player.userId : null,
    'name' in player ? player.name : null,
  ]);
  const r = z.object({ id: z.coerce.number(), user_id: z.coerce.number() }).parse(rows[0]);
  return { id: r.id, userId: r.user_id };
}

/** The account with this name, if there is one (the name as stored). */
export async function accountByName(auth: RequestAuth, name: string): Promise<{ id: number; name: string } | null> {
  const rows = await callProc(auth.account, 'player_by_name', [name]);
  return rows[0] ? z.object({ id: z.coerce.number(), name: z.string() }).parse(rows[0]) : null;
}

/** Removes a seat before the game starts (game_seat_remove). */
export async function removeSeat(auth: RequestAuth, gameId: number, seatId: number): Promise<Ok> {
  await callProc(auth.account, 'game_seat_remove', [requireUser(auth), gameId, seatId]);
  return OK;
}

/** Changes many seats at once (game_seats_set); each seat's comment is cleaned first. */
export async function setSeats(auth: RequestAuth, gameId: number, changes: SeatsInput['seats'] | Array<{ seat: number } & FieldsInput>): Promise<Ok> {
  const list = changes.map(({ seat, ...fields }) => seatChange(seat, fields));
  await callProc(auth.account, 'game_seats_set', [requireUser(auth), gameId, JSON.stringify(list)]);
  return OK;
}

/**
 * Hands out roles to the seats at random (game_assign_roles).
 * @param auth - The request's login (the game's editor).
 * @param gameId - The game.
 * @param r - The roles to hand out, one per seat.
 * @param pick - For tests: a random whole number below `max`.
 */
export async function assignRoles(auth: RequestAuth, gameId: number, r: RolesInput, pick?: (max: number) => number): Promise<Ok> {
  const roles = shuffled(r.roles, pick).map((role) => ({ name: role.name, hidden: role.hidden ? 1 : 0 }));
  await callProc(auth.account, 'game_assign_roles', [requireUser(auth), gameId, JSON.stringify(roles)]);
  return OK;
}

/**
 * Asks for, or withdraws a request for, a replacement for a seat (seat_replacement_set).
 * @returns changed: false when it was already so.
 */
export async function setReplacementWanted(auth: RequestAuth, gameId: number, seatId: number, wanted: boolean): Promise<{ changed: boolean }> {
  const rows = await callProc(auth.account, 'seat_replacement_set', [requireUser(auth), gameId, seatId, wanted ? 1 : 0]);
  return { changed: z.object({ changed: z.coerce.number() }).parse(rows[0]).changed === 1 };
}

const handoverRow = z.object({ holder_number: z.coerce.number() });

/** You step into a seat that asks for a replacement. */
export async function replaceInSeat(auth: RequestAuth, gameId: number, seatId: number): Promise<{ holderNumber: number }> {
  const rows = await callProc(auth.account, 'seat_handover', [requireUser(auth), gameId, seatId, null, null, null, 1]);
  return { holderNumber: handoverRow.parse(rows[0]).holder_number };
}

/** A moderator puts someone in the seat. */
export async function addHolder(auth: RequestAuth, gameId: number, seatId: number, h: HolderAdd): Promise<{ holderNumber: number }> {
  const rows = await callProc(auth.account, 'seat_handover', [requireUser(auth), gameId, seatId, h.userId, h.period, h.number, 0]);
  return { holderNumber: handoverRow.parse(rows[0]).holder_number };
}

/** Undoes a seat's latest handover (seat_handover_undo). */
export async function undoHandover(auth: RequestAuth, gameId: number, seatId: number): Promise<Ok> {
  await callProc(auth.account, 'seat_handover_undo', [requireUser(auth), gameId, seatId]);
  return OK;
}

/** The role types, for the seat editor (role_types_list). */
export async function roleTypes(auth: RequestAuth): Promise<RoleType[]> {
  requireUser(auth);
  const rows = await callProc(auth.account, 'role_types_list', []);
  return z.array(z.object({ id: z.coerce.number(), type: z.string() })).parse(rows);
}
