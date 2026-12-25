// Moderator tools, part three (step 5.5c; shapes and the list:
// cassy-shared/api chatSetup.ts): chat room setup and the broadcast. Every
// one needs a login; who may and when is decided in SQL. A game is public to
// anyone logged in, so "you may not" answers 403 here; a room or place that
// isn't this game's answers 404.

import type { FastifyInstance } from 'fastify';
import {
  Broadcast,
  BroadcastResult,
  BulkChats,
  ModChats,
  ChatSetup,
  Created,
  Deleted,
  LockSet,
  NewId,
  PlaceMember,
  PlaceSet,
  RoomCreate,
  RoomSet,
  RoomsDelete,
  WindowSet,
} from 'cassy-shared/api';
import { z } from 'zod';
import { composeMessage } from '../../chat/rules.ts';
import {
  addPlace,
  broadcast,
  chatSetup,
  createRoom,
  deleteRooms,
  lockPlace,
  lockRoom,
  makeModChats,
  makePairChats,
  removePlace,
  resetPlace,
  resetRoom,
  setPlace,
  setRoom,
  setWindow,
} from '../../chat/setup.ts';
import { answer, BadRequest, body, idParam } from '../shapes.ts';

const tools = { config: { login: true, refusals: { not_allowed: 403 } } } as const;
const Ok = z.object({ ok: z.literal(true) });

const MEMBER =
  'seat (a seat of the game) or user (one of its moderators), and optionally color (#rrggbb) or profileColor, alias, hidden and maxPosts (0 to 9999 or null)';
const LOCK = 'Send lock: Off, On or Secure.';
const BULK = 'Send roomMaxPosts and playerMaxPosts (0 to 9999 or null), and playerColor (#rrggbb) or profileColor.';

/**
 * Registers the chat setup endpoints (rooms, places, locks, windows, resets, bulk rooms) and the broadcast.
 * @param api - The Fastify app; routes are registered under /api.
 */
export function chatSetupRoutes(api: FastifyInstance): void {
  const base = '/games/:id/chat/setup';
  const game = (req: Parameters<typeof idParam>[0]) => idParam(req, 'id');
  const room = (req: Parameters<typeof idParam>[0]) => idParam(req, 'room');
  const place = (req: Parameters<typeof idParam>[0]) => idParam(req, 'place');

  api.get(base, tools, async (req) => answer(ChatSetup, await chatSetup(req.auth, game(req))));

  api.post(`${base}/rooms`, tools, async (req) => {
    const r = body(req, RoomCreate, `Send name (up to 100 characters), maxPosts (0 to 9999 or null) and members: each ${MEMBER}.`);
    return answer(NewId, await createRoom(req.auth, game(req), r));
  });

  api.post(`${base}/rooms/delete`, tools, async (req) => {
    const d = body(req, RoomsDelete, 'Send rooms: the ids of the rooms to delete.');
    return answer(Deleted, await deleteRooms(req.auth, game(req), d.rooms));
  });

  api.put(`${base}/rooms/:room`, tools, async (req) => {
    const r = body(req, RoomSet, 'Send name (up to 100 characters) or maxPosts (0 to 9999 or null).');
    return answer(Ok, await setRoom(req.auth, game(req), room(req), r));
  });

  api.put(`${base}/rooms/:room/lock`, tools, async (req) =>
    answer(Ok, await lockRoom(req.auth, game(req), room(req), body(req, LockSet, LOCK))),
  );

  api.post(`${base}/rooms/:room/reset`, tools, async (req) => answer(Ok, await resetRoom(req.auth, game(req), room(req))));

  api.post(`${base}/rooms/:room/places`, tools, async (req) => {
    const m = body(req, PlaceMember, `Send ${MEMBER}.`);
    return answer(NewId, await addPlace(req.auth, game(req), room(req), m));
  });

  api.put(`${base}/rooms/:room/places/:place`, tools, async (req) => {
    const p = body(req, PlaceSet, 'Send any of color (#rrggbb), profileColor, alias, hidden and maxPosts (0 to 9999 or null).');
    return answer(Ok, await setPlace(req.auth, game(req), room(req), place(req), p));
  });

  api.delete(`${base}/rooms/:room/places/:place`, tools, async (req) =>
    answer(Ok, await removePlace(req.auth, game(req), room(req), place(req))),
  );

  api.put(`${base}/rooms/:room/places/:place/lock`, tools, async (req) =>
    answer(Ok, await lockPlace(req.auth, game(req), room(req), place(req), body(req, LockSet, LOCK))),
  );

  api.put(`${base}/rooms/:room/places/:place/window`, tools, async (req) => {
    const w = body(req, WindowSet, 'Send mode "open_now" or "close_now", or mode "set" with open and close (ISO times; close may be null).');
    return answer(Ok, await setWindow(req.auth, game(req), room(req), place(req), w));
  });

  api.post(`${base}/rooms/:room/places/:place/reset`, tools, async (req) =>
    answer(Ok, await resetPlace(req.auth, game(req), room(req), place(req))),
  );

  api.post(`${base}/mod-chats`, tools, async (req) =>
    answer(Created, await makeModChats(req.auth, game(req), body(req, ModChats, `${BULK} Optional kind: "mod" or "physics".`))),
  );

  api.post(`${base}/pair-chats`, tools, async (req) =>
    answer(Created, await makePairChats(req.auth, game(req), body(req, BulkChats, BULK))),
  );

  api.post('/games/:id/chat/broadcast', tools, async (req) => {
    const b = body(req, Broadcast, 'Send text, clientId (1 to 48 characters) and rooms (a list of room ids, or "all").');
    const message = composeMessage(b.text, []);
    if (!message) throw new BadRequest('That message is too long to send.');
    return answer(BroadcastResult, await broadcast(req.auth, game(req), message.html, b.clientId, b.rooms === 'all' ? null : b.rooms));
  });
}
