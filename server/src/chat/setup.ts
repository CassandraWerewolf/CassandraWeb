// Chat room setup (step 5.5c): the moderators' tools for a game's rooms. Each
// change is one procedure (sql/procedures/chatsetup/); who may make it and
// when is decided there (chat_setup_lock: the game's moderators, while it is
// in Sign-up or In Progress). Node turns times into the database's clock and
// cleans a broadcast like any chat message.

import type {
  BulkChats,
  ChatSetup,
  LockSet,
  PlaceMember,
  PlaceSet,
  RoomCreate,
  RoomSet,
  SetupPerson,
  SetupPlace,
  WindowSet,
} from 'cassy-shared/api';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { callProc } from '../db/callProc.ts';
import { dbDateTime } from '../games/moderation.ts';
import { PermissionDenied } from '../permissions.ts';

type Ok = { ok: true };
const OK: Ok = { ok: true };

function requireUser(auth: RequestAuth): number {
  if (!auth.user) throw new PermissionDenied('Log in to see this.');
  return auth.user.id;
}

const flag = z.coerce.number().transform((n) => n === 1);
const count = z.coerce.number();
const maybeNumber = z.coerce.number().nullable();
const lock = z.enum(['Off', 'On', 'Secure']);

const RoomRow = z.object({
  id: z.number(),
  name: z.string().nullable(),
  lock,
  max_post: maybeNumber,
  remaining_post: maybeNumber,
  created: z.string().nullable(),
  message_count: count,
});

const PlaceRow = z.object({
  id: z.number(),
  room_id: z.number(),
  seat_id: z.number().nullable(),
  user_id: z.number().nullable(),
  name: z.string().nullable(),
  moderator: flag,
  color: z.string(),
  alias: z.string().nullable(),
  hidden: flag,
  lock,
  max_post: maybeNumber,
  remaining_post: maybeNumber,
  open: z.string().nullable(),
  close: z.string().nullable(),
});

// A UNION of seats and moderators: MariaDB sends its id columns as strings.
const PersonRow = z.object({
  kind: z.enum(['seat', 'moderator']),
  seat_id: maybeNumber,
  user_id: z.coerce.number(),
  name: z.string(),
  alias: z.string().nullable(),
  dead: flag,
  modchat_id: maybeNumber,
  profile_color: z.string().nullable(),
});

/** Every room of the game with its places, and who can be added (the game's editors). */
export async function chatSetup(auth: RequestAuth, gameId: number): Promise<ChatSetup> {
  const user = requireUser(auth);
  const [rooms, places, people] = await Promise.all([
    callProc(auth.account, 'chat_setup_rooms', [user, gameId]),
    callProc(auth.account, 'chat_setup_places', [user, gameId]),
    callProc(auth.account, 'chat_setup_people', [user, gameId]),
  ]);
  const byRoom = new Map<number, SetupPlace[]>();
  for (const row of places) {
    const p = PlaceRow.parse(row);
    const list = byRoom.get(p.room_id) ?? [];
    list.push({
      id: p.id,
      seatId: p.seat_id,
      userId: p.user_id,
      name: p.name,
      moderator: p.moderator,
      color: p.color,
      alias: p.alias,
      hidden: p.hidden,
      lock: p.lock,
      maxPosts: p.max_post,
      remainingPosts: p.remaining_post,
      open: p.open,
      close: p.close,
    });
    byRoom.set(p.room_id, list);
  }
  return {
    rooms: rooms.map((row) => {
      const r = RoomRow.parse(row);
      return {
        id: r.id,
        name: r.name ?? '',
        lock: r.lock,
        maxPosts: r.max_post,
        remainingPosts: r.remaining_post,
        created: r.created,
        messageCount: r.message_count,
        places: byRoom.get(r.id) ?? [],
      };
    }),
    people: people.map((row): SetupPerson => {
      const p = PersonRow.parse(row);
      return {
        kind: p.kind,
        seatId: p.seat_id,
        userId: p.user_id,
        name: p.name,
        alias: p.alias,
        dead: p.dead,
        modChatId: p.modchat_id,
        profileColor: p.profile_color,
      };
    }),
  };
}

type MemberInput = z.output<typeof PlaceMember>;
type RoomInput = z.output<typeof RoomCreate>;
type RoomChange = z.output<typeof RoomSet>;
type PlaceChange = z.output<typeof PlaceSet>;
type WindowInput = z.output<typeof WindowSet>;
type BulkInput = z.output<typeof BulkChats>;

/** A member as the procedures read it (JSON). */
export function memberJson(m: MemberInput): Record<string, unknown> {
  return {
    seat: 'seat' in m ? m.seat : null,
    user: 'user' in m ? m.user : null,
    color: m.color ?? null,
    profileColor: m.profileColor ?? false,
    alias: m.alias ?? null,
    hidden: m.hidden ?? false,
    maxPosts: m.maxPosts ?? null,
  };
}

const idRow = z.object({ id: z.number() });

export async function createRoom(auth: RequestAuth, gameId: number, r: RoomInput): Promise<{ id: number }> {
  const rows = await callProc(auth.account, 'chat_room_create', [
    requireUser(auth),
    gameId,
    r.name,
    r.maxPosts,
    JSON.stringify(r.members.map(memberJson)),
  ]);
  return idRow.parse(rows[0]);
}

export async function setRoom(auth: RequestAuth, gameId: number, roomId: number, r: RoomChange): Promise<Ok> {
  const changes: Record<string, unknown> = {};
  if (r.name !== undefined) changes.name = r.name;
  if (r.maxPosts !== undefined) changes.maxPosts = r.maxPosts;
  await callProc(auth.account, 'chat_room_set', [requireUser(auth), gameId, roomId, JSON.stringify(changes)]);
  return OK;
}

export async function lockRoom(auth: RequestAuth, gameId: number, roomId: number, l: LockSet): Promise<Ok> {
  await callProc(auth.account, 'chat_room_lock', [requireUser(auth), gameId, roomId, l.lock]);
  return OK;
}

export async function resetRoom(auth: RequestAuth, gameId: number, roomId: number): Promise<Ok> {
  await callProc(auth.account, 'chat_room_reset', [requireUser(auth), gameId, roomId]);
  return OK;
}

export async function addPlace(auth: RequestAuth, gameId: number, roomId: number, m: MemberInput): Promise<{ id: number }> {
  const rows = await callProc(auth.account, 'chat_place_add', [requireUser(auth), gameId, roomId, JSON.stringify(memberJson(m))]);
  return idRow.parse(rows[0]);
}

/** Only the fields sent go to the procedure (it tells "not sent" from null). */
export function placeChanges(p: PlaceChange): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(p)) if (value !== undefined) out[key] = value;
  return out;
}

export async function setPlace(auth: RequestAuth, gameId: number, roomId: number, placeId: number, p: PlaceChange): Promise<Ok> {
  await callProc(auth.account, 'chat_place_set', [requireUser(auth), gameId, roomId, placeId, JSON.stringify(placeChanges(p))]);
  return OK;
}

export async function removePlace(auth: RequestAuth, gameId: number, roomId: number, placeId: number): Promise<Ok> {
  await callProc(auth.account, 'chat_place_remove', [requireUser(auth), gameId, roomId, placeId]);
  return OK;
}

export async function lockPlace(auth: RequestAuth, gameId: number, roomId: number, placeId: number, l: LockSet): Promise<Ok> {
  await callProc(auth.account, 'chat_place_lock', [requireUser(auth), gameId, roomId, placeId, l.lock]);
  return OK;
}

export async function setWindow(auth: RequestAuth, gameId: number, roomId: number, placeId: number, w: WindowInput): Promise<Ok> {
  await callProc(auth.account, 'chat_place_window', [
    requireUser(auth),
    gameId,
    roomId,
    placeId,
    w.mode,
    w.mode === 'set' ? dbDateTime(w.open) : null,
    w.mode === 'set' ? dbDateTime(w.close) : null,
  ]);
  return OK;
}

export async function resetPlace(auth: RequestAuth, gameId: number, roomId: number, placeId: number): Promise<Ok> {
  await callProc(auth.account, 'chat_place_reset', [requireUser(auth), gameId, roomId, placeId]);
  return OK;
}

export async function deleteRooms(auth: RequestAuth, gameId: number, rooms: number[]): Promise<{ deleted: number }> {
  const rows = await callProc(auth.account, 'chat_rooms_delete', [requireUser(auth), gameId, JSON.stringify(rooms)]);
  return { deleted: z.object({ deleted: count }).parse(rows[0]).deleted };
}

function bulkParams(b: BulkInput): [number | null, number | null, string | null, number] {
  return [b.roomMaxPosts, b.playerMaxPosts, b.playerColor ?? null, b.profileColor ? 1 : 0];
}

export async function makeModChats(
  auth: RequestAuth,
  gameId: number,
  b: BulkInput & { kind: 'mod' | 'physics' },
): Promise<{ created: number }> {
  const rows = await callProc(auth.account, 'chat_mod_chats', [requireUser(auth), gameId, ...bulkParams(b), b.kind]);
  return { created: z.object({ created: count }).parse(rows[0]).created };
}

export async function makePairChats(auth: RequestAuth, gameId: number, b: BulkInput): Promise<{ created: number }> {
  const rows = await callProc(auth.account, 'chat_pair_chats', [requireUser(auth), gameId, ...bulkParams(b)]);
  return { created: z.object({ created: count }).parse(rows[0]).created };
}

/** One message (already formatted and cleaned) in these rooms of the game, or all of them (null). */
export async function broadcast(
  auth: RequestAuth,
  gameId: number,
  html: string,
  clientId: string,
  rooms: number[] | null,
): Promise<{ rooms: number }> {
  const rows = await callProc(auth.account, 'chat_broadcast', [
    requireUser(auth),
    gameId,
    html,
    clientId,
    rooms === null ? null : JSON.stringify(rooms),
  ]);
  return { rooms: z.object({ rooms: count }).parse(rows[0]).rooms };
}
