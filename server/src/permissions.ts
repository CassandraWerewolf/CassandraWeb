// Who may see or change a game's data, following the secrecy pledge
// (secrecy_pledge.html):
//  - During a game only its moderators see everything.
//  - Only a chat room's members read it; once the game is Finished, all
//    chats are public.
//  - Admins (level 1-2) see a game's data only once it is Finished.
//
// The rules themselves live once, in SQL (sql/procedures/perm/, ported from
// werewolf/php/permissions.php), so the procedures that change a game or show
// its secrets apply the very same rules. This module reads ids from the
// browser, asks the database (one call per check) and refuses with the old
// site's messages. It always asks about the logged-in user from the auth
// hook (request.auth), never a user id sent by the browser.

import { z } from 'zod';
import { callProc } from './db/callProc.ts';
import type { RequestAuth } from './api/session.ts';

/** The tables whose records belong to a game (php record_game_id). */
export const RECORD_TABLES = ['Chat_rooms', 'Locations', 'Exits', 'Items', 'Item_templates'] as const;
/** A table whose records belong to a game. */
export type RecordTable = (typeof RECORD_TABLES)[number];

const MAX_ID = 4_294_967_295;

/**
 * An id sent by the browser: digits only (zero-padded is fine), at most 10
 * of them, above 0; anything else is 0, which matches nothing. As PHP's
 * perm_id, plus: above the columns' maximum is 0 too.
 */
export function permId(value: unknown): number {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 && value <= MAX_ID ? value : 0;
  if (typeof value === 'string' && /^\d{1,10}$/.test(value)) {
    const n = Number(value);
    return n > 0 && n <= MAX_ID ? n : 0;
  }
  return 0;
}

/** A refusal: the API answers 403 forbidden with this message. */
export class PermissionDenied extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermissionDenied';
  }
}

/** A database flag (0 or 1) as a boolean. */
const flag = z.coerce.number().transform((n) => n === 1);

const GameRow = z.object({
  game_id: z.number(),
  status: z.string(),
  can_edit: flag,
  can_close: flag,
  is_participant: flag,
  is_current_player: flag,
  can_use_chat: flag,
});
const RoomRow = z.object({ game_id: z.coerce.number(), can_read: flag });
const RecordRow = z.object({ game_id: z.coerce.number(), can_edit: flag });

/** What the logged-in user may do with a game (perm_game). */
export interface GameAccess {
  /** The game's status; a sub-thread's is its parent's. Null: no such game. */
  status: string | null;
  /** A moderator of this game, or level 1-2 once Finished; nobody once Canceled. */
  canEdit: boolean;
  /** A level 1 admin, and the game itself is In Progress. */
  canClose: boolean;
  /** A moderator, player, replacement or replaced player (a sub-thread counts its parent's). */
  isParticipant: boolean;
  /** Holds a seat in this very game now (player or latest replacement). */
  isCurrentPlayer: boolean;
  /** Participants while the game runs; anyone logged in once Finished. */
  canUseChat: boolean;
}

const NO_ACCESS: GameAccess = {
  status: null,
  canEdit: false,
  canClose: false,
  isParticipant: false,
  isCurrentPlayer: false,
  canUseChat: false,
};

/** What the logged-in user may do with game `gameId` (all false when logged out or no such game). */
export async function gameAccess(auth: RequestAuth, gameId: number): Promise<GameAccess> {
  if (!auth.user || gameId <= 0) return NO_ACCESS;
  const rows = await callProc(auth.account, 'perm_game', [auth.user.id, gameId]);
  if (rows.length === 0) return NO_ACCESS;
  const r = GameRow.parse(rows[0]);
  return {
    status: r.status,
    canEdit: r.can_edit,
    canClose: r.can_close,
    isParticipant: r.is_participant,
    isCurrentPlayer: r.is_current_player,
    canUseChat: r.can_use_chat,
  };
}

/** Whose game a chat room is (0: none), and whether the logged-in user may read it. */
export async function chatRoomAccess(auth: RequestAuth, roomId: number): Promise<{ gameId: number; canRead: boolean }> {
  if (!auth.user || roomId <= 0) return { gameId: 0, canRead: false };
  const r = RoomRow.parse((await callProc(auth.account, 'perm_chat_room', [auth.user.id, roomId]))[0]);
  return { gameId: r.game_id, canRead: r.can_read };
}

/** The game a record belongs to (0: none), and whether the logged-in user may edit that game. */
export async function recordAccess(auth: RequestAuth, table: RecordTable, id: number): Promise<{ gameId: number; canEdit: boolean }> {
  if (!auth.user || id <= 0) return { gameId: 0, canEdit: false };
  const r = RecordRow.parse((await callProc(auth.account, 'perm_record', [auth.user.id, table, id]))[0]);
  return { gameId: r.game_id, canEdit: r.can_edit };
}

// --- Guards for endpoints: refuse (PermissionDenied → 403) unless allowed -------

/** Unless the logged-in user may edit the game. Returns the game id. */
export async function requireGameEditor(auth: RequestAuth, rawGameId: unknown): Promise<number> {
  const gameId = permId(rawGameId);
  if (!(await gameAccess(auth, gameId)).canEdit) {
    throw new PermissionDenied('You must be a moderator of this game to do that.');
  }
  return gameId;
}

/** Unless the record (a chat room, location, exit, item or template) belongs to game `rawGameId`. */
export async function requireRecordInGame(auth: RequestAuth, table: RecordTable, rawId: unknown, rawGameId: unknown): Promise<void> {
  const gameId = permId(rawGameId);
  if (gameId === 0 || (await recordAccess(auth, table, permId(rawId))).gameId !== gameId) {
    throw new PermissionDenied("That doesn't belong to this game.");
  }
}

/**
 * A field that points at another record (a location's chat room, an item's
 * template, a game). Empty means "none" and is fine; anything else must
 * belong to a game the logged-in user may edit, so a moderator can't link
 * their game to another game's private chat room.
 */
export async function requireEditableReference(auth: RequestAuth, table: RecordTable | 'Games', rawId: unknown): Promise<void> {
  if (rawId === null || rawId === undefined || rawId === '') return;
  const canEdit =
    table === 'Games' ? (await gameAccess(auth, permId(rawId))).canEdit : (await recordAccess(auth, table, permId(rawId))).canEdit;
  if (!canEdit) throw new PermissionDenied("That doesn't belong to a game you moderate.");
}

/** Unless the logged-in user may use the game's communications. Returns the game id. */
export async function requireGameChat(auth: RequestAuth, rawGameId: unknown): Promise<number> {
  const gameId = permId(rawGameId);
  if (!(await gameAccess(auth, gameId)).canUseChat) {
    throw new PermissionDenied(
      "Only this game's players and moderators can use its communications until the game is finished.",
    );
  }
  return gameId;
}
