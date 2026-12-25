// Moderator tools, part three (step 5.5c): chat room setup. All need a login;
// only the game's moderators may (admins too, but only Finished games, whose
// rooms are closed to setup), and only while the game is in Sign-up or In
// Progress: decided in SQL.
//
//   GET    /api/games/:id/chat/setup                             → ChatSetup  rooms, places, seats and moderators
//   POST   /api/games/:id/chat/setup/rooms              RoomCreate  → {id}  a room (every moderator added)
//   PUT    /api/games/:id/chat/setup/rooms/:room        RoomSet       name, post limit
//   PUT    /api/games/:id/chat/setup/rooms/:room/lock   LockSet
//   POST   /api/games/:id/chat/setup/rooms/:room/reset                 the room's posts back to its limit
//   POST   /api/games/:id/chat/setup/rooms/:room/places PlaceMember → {id}  add a seat or a moderator
//   PUT    /api/games/:id/chat/setup/rooms/:room/places/:place         PlaceSet
//   DELETE /api/games/:id/chat/setup/rooms/:room/places/:place
//   PUT    /api/games/:id/chat/setup/rooms/:room/places/:place/lock    LockSet
//   PUT    /api/games/:id/chat/setup/rooms/:room/places/:place/window  WindowSet
//   POST   /api/games/:id/chat/setup/rooms/:room/places/:place/reset   the member's posts back to their limit
//   POST   /api/games/:id/chat/setup/rooms/delete      RoomsDelete → {deleted}  rooms, messages and all
//   POST   /api/games/:id/chat/setup/mod-chats         ModChats    → {created}  a room per seat with the moderators
//   POST   /api/games/:id/chat/setup/pair-chats        BulkChats   → {created}  a room per two seats
//   POST   /api/games/:id/chat/broadcast               Broadcast   → {rooms}    one message in many rooms
// Every change answers {ok: true} unless it says otherwise.
//
// Moderators' places can't be removed, hidden, locked, limited or windowed
// (409 moderator_place): every moderator is in every room. Colours are
// #rrggbb (the apps use a colour picker; Todd, 2026-12-24).
import { z } from 'zod';

const id = z.number().int().positive();
const when = z.string();

/** A colour as #rrggbb (the apps' colour picker gives it so); what the database's checks accept. */
export const ColorInput = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** Posts allowed; null = no limit. */
export const PostLimitInput = z.number().int().min(0).max(9999).nullable();

/** Trimmed; an empty string means "none" (null). */
const optionalText = (max: number) =>
  z
    .string()
    .transform((t) => t.trim())
    .pipe(z.string().max(max))
    .transform((t) => (t === '' ? null : t))
    .nullable();

export const ChatLock = z.enum(['Off', 'On', 'Secure']);
export type ChatLock = z.infer<typeof ChatLock>;

const placeFields = {
  color: ColorInput.optional(),
  /** true: the person's own profile colour (a seat: its holder now), else black. */
  profileColor: z.boolean().optional(),
  alias: optionalText(50).optional(),
  /** Hidden members read but never show in the member list or as typing. */
  hidden: z.boolean().optional(),
  maxPosts: PostLimitInput.optional(),
};

/** A new member: one of the game's seats, or one of its moderators. */
export const PlaceMember = z.union([
  z.strictObject({ seat: id, ...placeFields }),
  z.strictObject({ user: id, ...placeFields }),
]);
export type PlaceMember = z.input<typeof PlaceMember>;

export const RoomCreate = z.strictObject({
  /** 0 to 100 characters, trimmed; blank: "Unnamed Chat Room". */
  name: z.string().transform((t) => t.trim()).pipe(z.string().max(100)),
  maxPosts: PostLimitInput.default(null),
  members: z.array(PlaceMember).max(500).default([]),
});
export type RoomCreate = z.input<typeof RoomCreate>;

export const RoomSet = z.strictObject({
  name: z.string().transform((t) => t.trim()).pipe(z.string().max(100)).optional(),
  maxPosts: PostLimitInput.optional(),
});
export type RoomSet = z.input<typeof RoomSet>;

export const PlaceSet = z.strictObject(placeFields);
export type PlaceSet = z.input<typeof PlaceSet>;

export const LockSet = z.strictObject({ lock: ChatLock });
export type LockSet = z.input<typeof LockSet>;

/**
 * What a member may read: the messages posted from `open` to `close` (UTC ISO;
 * close null: still open). "open_now": from now on only (as the old eye);
 * "close_now": nothing new from now.
 */
export const WindowSet = z.union([
  z.strictObject({ mode: z.literal('set'), open: z.iso.datetime({ offset: true }), close: z.iso.datetime({ offset: true }).nullable() }),
  z.strictObject({ mode: z.literal('open_now') }),
  z.strictObject({ mode: z.literal('close_now') }),
]);
export type WindowSet = z.input<typeof WindowSet>;

export const RoomsDelete = z.strictObject({ rooms: z.array(id).min(1).max(1000) });
export type RoomsDelete = z.input<typeof RoomsDelete>;

/** Mod chats and pair chats: the same settings for every room and player. */
export const BulkChats = z
  .strictObject({
    roomMaxPosts: PostLimitInput.default(null),
    playerMaxPosts: PostLimitInput.default(null),
    playerColor: ColorInput.optional(),
    profileColor: z.boolean().default(false),
  });
export type BulkChats = z.input<typeof BulkChats>;

/** Mod chats: the bulk settings, plus the rooms' kind ("Physics Chat - <name>" for a physics game). */
export const ModChats = BulkChats.extend({ kind: z.enum(['mod', 'physics']).default('mod') });
export type ModChats = z.input<typeof ModChats>;

export const Broadcast = z.strictObject({
  /** As typed; formatted and cleaned like any chat message. */
  text: z.string().max(65_535),
  /** The app's id for this broadcast (1-48 characters): a resend with it posts nothing twice. */
  clientId: z.string().min(1).max(48),
  /** These rooms of the game, or "all". */
  rooms: z.union([z.literal('all'), z.array(id).min(1).max(1000)]),
});
export type Broadcast = z.input<typeof Broadcast>;

export const SetupPlace = z.object({
  id,
  /** A seat's place (goes with the seat to a replacement), or null for a person's. */
  seatId: id.nullable(),
  /** The person: the seat's holder now, or the person the place belongs to. */
  userId: id.nullable(),
  name: z.string().nullable(),
  moderator: z.boolean(),
  color: z.string(),
  alias: z.string().nullable(),
  hidden: z.boolean(),
  lock: ChatLock,
  maxPosts: z.number().nullable(),
  remainingPosts: z.number().nullable(),
  open: when.nullable(),
  close: when.nullable(),
});
export type SetupPlace = z.infer<typeof SetupPlace>;

export const SetupRoom = z.object({
  id,
  name: z.string(),
  lock: ChatLock,
  maxPosts: z.number().nullable(),
  remainingPosts: z.number().nullable(),
  created: when.nullable(),
  messageCount: z.number(),
  places: z.array(SetupPlace),
});
export type SetupRoom = z.infer<typeof SetupRoom>;

/** Who can be added: the game's seats (holder now) and its moderators. */
export const SetupPerson = z.object({
  kind: z.enum(['seat', 'moderator']),
  seatId: id.nullable(),
  userId: id,
  name: z.string(),
  alias: z.string().nullable(),
  dead: z.boolean(),
  /** The seat's mod chat room. */
  modChatId: id.nullable(),
  profileColor: z.string().nullable(),
});
export type SetupPerson = z.infer<typeof SetupPerson>;

export const ChatSetup = z.object({ rooms: z.array(SetupRoom), people: z.array(SetupPerson) });
export type ChatSetup = z.infer<typeof ChatSetup>;

export const Created = z.object({ created: z.number().int().min(0) });
export const Deleted = z.object({ deleted: z.number().int().min(0) });
export const BroadcastResult = z.object({ rooms: z.number().int().min(0) });
