// Moderator tools, part three (step 5.5c): chat room setup. All need a login;
// only the game's moderators may (admins too, but only Finished games, whose
// rooms are closed to setup), and only while the game is in Sign-up or In
// Progress: decided in SQL.
//
//   GET    /api/games/:id/chat/setup                             → ChatSetup  rooms, places, seats, moderators and guests
//   POST   /api/games/:id/chat/setup/rooms              RoomCreate  → {id}  a room (every moderator added)
//   PUT    /api/games/:id/chat/setup/rooms/:room        RoomSet       name, post limit
//   PUT    /api/games/:id/chat/setup/rooms/:room/lock   LockSet
//   POST   /api/games/:id/chat/setup/rooms/:room/reset                 the room's posts back to its limit
//   POST   /api/games/:id/chat/setup/rooms/:room/places PlaceMember → {id}  add a seat, a moderator or a guest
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
// (409 moderator_place): every moderator is in every room. A guest's place
// (someone the moderators let in without a seat, such as a mentor; issue #68)
// takes every setting a seat's does. Colors are
// #rrggbb (the apps use a color picker; Todd, 2026-12-24).
import { z } from 'zod';

const id = z.number().int().positive();
/** UTC, ISO 8601. */
const when = z.string();

/** A color as #rrggbb: what the apps' color picker gives and the database's checks accept. */
export const ColorInput = z.string().regex(/^#[0-9a-fA-F]{6}$/);

/** A post limit: how many posts are allowed (0-9999); null means no limit. */
export const PostLimitInput = z.number().int().min(0).max(9999).nullable();

/** Optional text of at most `max` characters: trimmed; an empty string means "none" (null). */
const optionalText = (max: number) =>
  z
    .string()
    .transform((t) => t.trim())
    .pipe(z.string().max(max))
    .transform((t) => (t === '' ? null : t))
    .nullable();

/** A room's or member's lock: Off, On, or Secure (a lock the dawn chat reset leaves in place). */
export const ChatLock = z.enum(['Off', 'On', 'Secure']);
/** A chat lock: Off, On or Secure. */
export type ChatLock = z.infer<typeof ChatLock>;

/** The settings of a member's place in a room, each optional. */
const placeFields = {
  /** The member's color in the room. */
  color: ColorInput.optional(),
  /** true: the person's own profile color (a seat: its holder now), else black. */
  profileColor: z.boolean().optional(),
  alias: optionalText(50).optional(),
  /** Hidden members read but never show in the member list or as typing. */
  hidden: z.boolean().optional(),
  maxPosts: PostLimitInput.optional(),
};

/** A new member: one of the game's seats, or one of its moderators or guests (`user`). */
export const PlaceMember = z.union([
  z.strictObject({ seat: id, ...placeFields }),
  z.strictObject({ user: id, ...placeFields }),
]);
/** A new member for a room, as sent. */
export type PlaceMember = z.input<typeof PlaceMember>;

/**
 * The body of POST /api/games/:id/chat/setup/rooms: a new room, its post limit and first members (every moderator is added too).
 */
export const RoomCreate = z.strictObject({
  /** 0 to 100 characters, trimmed; blank: "Unnamed Chat Room". */
  name: z.string().transform((t) => t.trim()).pipe(z.string().max(100)),
  maxPosts: PostLimitInput.default(null),
  members: z.array(PlaceMember).max(500).default([]),
});
/** A new chat room, as sent. */
export type RoomCreate = z.input<typeof RoomCreate>;

/** The body of PUT /api/games/:id/chat/setup/rooms/:room: a new name or post limit. */
export const RoomSet = z.strictObject({
  name: z.string().transform((t) => t.trim()).pipe(z.string().max(100)).optional(),
  maxPosts: PostLimitInput.optional(),
});
/** Room changes, as sent. */
export type RoomSet = z.input<typeof RoomSet>;

/** The body of PUT /api/games/:id/chat/setup/rooms/:room/places/:place: a member's new settings. */
export const PlaceSet = z.strictObject(placeFields);
/** A member's new settings, as sent. */
export type PlaceSet = z.input<typeof PlaceSet>;

/** The body of the room and member lock endpoints: the new lock. */
export const LockSet = z.strictObject({ lock: ChatLock });
/** A new chat lock, as sent. */
export type LockSet = z.input<typeof LockSet>;

/**
 * The body of PUT …/places/:place/window: what a member may read.
 *
 * @remarks `set`: the messages posted from `open` to `close` (UTC ISO; close null: still open). `open_now`: from now on only (as the old eye). `close_now`: nothing new from now.
 */
export const WindowSet = z.union([
  z.strictObject({ mode: z.literal('set'), open: z.iso.datetime({ offset: true }), close: z.iso.datetime({ offset: true }).nullable() }),
  z.strictObject({ mode: z.literal('open_now') }),
  z.strictObject({ mode: z.literal('close_now') }),
]);
/** A member's read window, as sent. */
export type WindowSet = z.input<typeof WindowSet>;

/** The body of POST /api/games/:id/chat/setup/rooms/delete: the rooms to delete, messages and all. */
export const RoomsDelete = z.strictObject({ rooms: z.array(id).min(1).max(1000) });
/** Rooms to delete, as sent. */
export type RoomsDelete = z.input<typeof RoomsDelete>;

/**
 * The body of POST /api/games/:id/chat/setup/pair-chats, and the base of mod chats: the same settings for every room and player.
 */
export const BulkChats = z
  .strictObject({
    /** Each room's post limit; null: none. */
    roomMaxPosts: PostLimitInput.default(null),
    /** Each player's post limit; null: none. */
    playerMaxPosts: PostLimitInput.default(null),
    /** The players' color, unless profileColor. */
    playerColor: ColorInput.optional(),
    profileColor: z.boolean().default(false),
  });
/** Bulk room settings, as sent. */
export type BulkChats = z.input<typeof BulkChats>;

/** Mod chats: the bulk settings, plus the rooms' kind ("Physics Chat - <name>" for a physics game). */
export const ModChats = BulkChats.extend({ kind: z.enum(['mod', 'physics']).default('mod') });
/** The body of POST /api/games/:id/chat/setup/mod-chats, as sent. */
export type ModChats = z.input<typeof ModChats>;

/** The body of POST /api/games/:id/chat/broadcast: one message posted in many rooms. */
export const Broadcast = z.strictObject({
  /** As typed; formatted and cleaned like any chat message. */
  text: z.string().max(65_535),
  /** The app's id for this broadcast (1-48 characters): a resend with it posts nothing twice. */
  clientId: z.string().min(1).max(48),
  /** These rooms of the game, or "all". */
  rooms: z.union([z.literal('all'), z.array(id).min(1).max(1000)]),
});
/** A broadcast message, as sent. */
export type Broadcast = z.input<typeof Broadcast>;

/** A member's place in a room, as the setup page shows it. */
export const SetupPlace = z.object({
  id,
  /** A seat's place (goes with the seat to a replacement), or null for a person's. */
  seatId: id.nullable(),
  /** The person: the seat's holder now, or the person the place belongs to. */
  userId: id.nullable(),
  name: z.string().nullable(),
  /** The place is a moderator's (always in every room; can't be changed much). */
  moderator: z.boolean(),
  /** The place is a guest's: someone let into the room without a seat (issue #68). Every setting applies, as for a seat. */
  guest: z.boolean(),
  color: z.string(),
  alias: z.string().nullable(),
  hidden: z.boolean(),
  lock: ChatLock,
  maxPosts: z.number().nullable(),
  /** Posts left under maxPosts; null: no limit. */
  remainingPosts: z.number().nullable(),
  /** The read window: from `open` to `close` (UTC); both null: the whole room. */
  open: when.nullable(),
  close: when.nullable(),
});
/** A member's place in a room. */
export type SetupPlace = z.infer<typeof SetupPlace>;

/** A room as the setup page shows it, with its places. */
export const SetupRoom = z.object({
  id,
  name: z.string(),
  lock: ChatLock,
  maxPosts: z.number().nullable(),
  remainingPosts: z.number().nullable(),
  /** When the room was made (UTC), or null. */
  created: when.nullable(),
  messageCount: z.number(),
  places: z.array(SetupPlace),
});
/** A chat room on the setup page. */
export type SetupRoom = z.infer<typeof SetupRoom>;

/** Who can be added: the game's seats (holder now), its moderators and its guests. */
export const SetupPerson = z.object({
  kind: z.enum(['seat', 'moderator', 'guest']),
  seatId: id.nullable(),
  userId: id,
  name: z.string(),
  alias: z.string().nullable(),
  /** The seat is dead. */
  dead: z.boolean(),
  /** The seat's mod chat room. */
  modChatId: id.nullable(),
  /** Their profile's chat color, or null. */
  profileColor: z.string().nullable(),
});
/** Someone who can be added to a room. */
export type SetupPerson = z.infer<typeof SetupPerson>;

/** The answer of GET /api/games/:id/chat/setup: the game's rooms and who can be added. */
export const ChatSetup = z.object({ rooms: z.array(SetupRoom), people: z.array(SetupPerson) });
/** A game's chat setup. */
export type ChatSetup = z.infer<typeof ChatSetup>;

/** The answer of the mod-chat and pair-chat endpoints: how many rooms were made. */
export const Created = z.object({ created: z.number().int().min(0) });
/** The answer of POST …/rooms/delete: how many rooms were deleted. */
export const Deleted = z.object({ deleted: z.number().int().min(0) });
/** The answer of POST /api/games/:id/chat/broadcast: how many rooms got the message. */
export const BroadcastResult = z.object({ rooms: z.number().int().min(0) });
