// Moderator tools, part two: sign-up, seats, roles and replacements
// (src/api/seats.ts has the list and the rules).
import { z } from 'zod';
import {
  Changed,
  Handover,
  type HolderAdd,
  NewSeat,
  RoleType,
  type RolesAssign,
  type SeatAdd,
  type SeatFields,
  type SeatsSet,
} from '../api/seats.ts';
import { NewId } from '../api/moderation.ts';
import { apiCall } from './http.ts';

/** The answer `{ok: true}`. */
const Ok = z.object({ ok: z.literal(true) });

/** Join a game in Sign-up; answers your new seat's id. */
export const signUp = (game: number) => apiCall('POST', `games/${game}/signup`, {}, NewId);

/** Confirms you're still coming to a game in Sign-up (PUT /api/games/:id/signup/confirm). */
export const confirmSignup = (game: number) => apiCall('PUT', `games/${game}/signup/confirm`, {}, Ok);

/** Leaves a game in Sign-up (DELETE /api/games/:id/signup). */
export const leaveSignup = (game: number) => apiCall('DELETE', `games/${game}/signup`, undefined, Ok);

/** Add a player: an account by id, or by name (a name with no account yet is checked on BGG). */
export const addSeat = (game: number, player: SeatAdd) => apiCall('POST', `games/${game}/seats`, player, NewSeat);

/** Removes a seat before the game starts (DELETE /api/games/:id/seats/:seat; editors). */
export const removeSeat = (game: number, seat: number) => apiCall('DELETE', `games/${game}/seats/${seat}`, undefined, Ok);

/** Change only the fields given. */
export const setSeat = (game: number, seat: number, fields: SeatFields) => apiCall('PUT', `games/${game}/seats/${seat}`, fields, Ok);

/** Changes many seats at once (PUT /api/games/:id/seats; editors). */
export const setSeats = (game: number, seats: SeatsSet) => apiCall('PUT', `games/${game}/seats`, seats, Ok);

/** The roles are shuffled on the server. */
export const assignRoles = (game: number, roles: RolesAssign) => apiCall('POST', `games/${game}/roles/assign`, roles, Ok);

/**
 * Asks for a replacement for a seat (POST …/seats/:seat/replacement; its holder or a moderator). `changed` is false when it already asked.
 */
export const askReplacement = (game: number, seat: number) => apiCall('POST', `games/${game}/seats/${seat}/replacement`, {}, Changed);

/** Withdraws a seat's request for a replacement (DELETE …/seats/:seat/replacement). */
export const withdrawReplacement = (game: number, seat: number) =>
  apiCall('DELETE', `games/${game}/seats/${seat}/replacement`, undefined, Changed);

/** Step into a seat that asks for a replacement. */
export const replaceInSeat = (game: number, seat: number) => apiCall('POST', `games/${game}/seats/${seat}/replace`, {}, Handover);

/** A moderator puts someone in the seat. */
export const addHolder = (game: number, seat: number, holder: HolderAdd) =>
  apiCall('POST', `games/${game}/seats/${seat}/holders`, holder, Handover);

/** Undoes a seat's latest handover (DELETE …/seats/:seat/holders/latest; editors). */
export const undoHandover = (game: number, seat: number) => apiCall('DELETE', `games/${game}/seats/${seat}/holders/latest`, undefined, Ok);

/** The role types, for the seat editor (GET /api/role-types). */
export const roleTypes = () => apiCall('GET', 'role-types', undefined, z.array(RoleType));
