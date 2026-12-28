// Moderator tools, part three: chat room setup (src/api/chatSetup.ts has the list and the rules).
import { z } from 'zod';
import {
  type Broadcast,
  BroadcastResult,
  type BulkChats,
  type ModChats,
  ChatSetup,
  type ChatLock,
  Created,
  Deleted,
  type PlaceMember,
  type PlaceSet,
  type RoomCreate,
  type RoomSet,
  type WindowSet,
} from '../api/chatSetup.ts';
import { NewId } from '../api/moderation.ts';
import { apiCall } from './http.ts';

const Ok = z.object({ ok: z.literal(true) });
/** The chat setup path of a game. */
const setup = (game: number) => `games/${game}/chat/setup`;
/** The setup path of one room. */
const roomPath = (game: number, room: number) => `${setup(game)}/rooms/${room}`;
/** The setup path of one member's place in a room. */
const placePath = (game: number, room: number, place: number) => `${roomPath(game, room)}/places/${place}`;

/** Every room of the game with its places, and the seats and moderators that can be added. */
export const chatSetup = (game: number) => apiCall('GET', setup(game), undefined, ChatSetup);

/** A new room; every moderator of the game is added to it too. */
export const createRoom = (game: number, room: RoomCreate) => apiCall('POST', `${setup(game)}/rooms`, room, NewId);

/** Renames a room or changes its post limit (PUT …/chat/setup/rooms/:room). */
export const setRoom = (game: number, room: number, changes: RoomSet) => apiCall('PUT', roomPath(game, room), changes, Ok);

/** Sets a room's lock (PUT …/rooms/:room/lock). */
export const lockRoom = (game: number, room: number, lock: ChatLock) => apiCall('PUT', `${roomPath(game, room)}/lock`, { lock }, Ok);

/** The room's remaining posts back to its limit (an On lock lifts; Secure stays). */
export const resetRoom = (game: number, room: number) => apiCall('POST', `${roomPath(game, room)}/reset`, {}, Ok);

/** Adds a seat or a moderator to a room (POST …/rooms/:room/places); answers the new place's id. */
export const addPlace = (game: number, room: number, member: PlaceMember) => apiCall('POST', `${roomPath(game, room)}/places`, member, NewId);

/** Changes a member's settings in a room (PUT …/places/:place). */
export const setPlace = (game: number, room: number, place: number, changes: PlaceSet) => apiCall('PUT', placePath(game, room, place), changes, Ok);

/** Removes a member from a room (DELETE …/places/:place). Moderators' places can't be removed. */
export const removePlace = (game: number, room: number, place: number) => apiCall('DELETE', placePath(game, room, place), undefined, Ok);

/** Sets one member's lock in a room (PUT …/places/:place/lock). */
export const lockPlace = (game: number, room: number, place: number, lock: ChatLock) =>
  apiCall('PUT', `${placePath(game, room, place)}/lock`, { lock }, Ok);

/** Sets what a member may read in a room (PUT …/places/:place/window). */
export const setWindow = (game: number, room: number, place: number, window: WindowSet) =>
  apiCall('PUT', `${placePath(game, room, place)}/window`, window, Ok);

/** Gives a member their posts back, up to their limit (POST …/places/:place/reset). */
export const resetPlace = (game: number, room: number, place: number) => apiCall('POST', `${placePath(game, room, place)}/reset`, {}, Ok);

/** Rooms, messages and all. */
export const deleteRooms = (game: number, rooms: number[]) => apiCall('POST', `${setup(game)}/rooms/delete`, { rooms }, Deleted);

/** A room per seat with the moderators; seats that have one are skipped. */
export const makeModChats = (game: number, settings: ModChats) => apiCall('POST', `${setup(game)}/mod-chats`, settings, Created);

/** A room per two seats; pairs that have one are skipped. */
export const makePairChats = (game: number, settings: BulkChats) => apiCall('POST', `${setup(game)}/pair-chats`, settings, Created);

/** One message in these rooms of the game (or "all"), locked rooms too. */
export const broadcastMessage = (game: number, message: Broadcast) => apiCall('POST', `games/${game}/chat/broadcast`, message, BroadcastResult);
