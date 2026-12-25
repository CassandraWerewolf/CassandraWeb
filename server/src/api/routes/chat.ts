// The chat endpoints (step 5.1; shapes and the list: cassy-shared/api chat.ts).
// Every one needs a login; who may read and post is decided in SQL, as the
// logged-in user (src/chat/rules.ts). A refusal answers as src/api/refusals.ts
// says: a room, thread or message you may not read is 404, like one that
// doesn't exist.

import type { FastifyInstance } from 'fastify';
import {
  ChatEditAnswer,
  ChatEditRequest,
  ChatHideAnswer,
  ChatHideRequest,
  ChatMessage,
  ChatMessageVersion,
  ChatPhase,
  ChatPostAnswer,
  ChatPostRequest,
  ChatReactAnswer,
  ChatReactRequest,
  ChatRoom,
  ChatRoomDetail,
  ChatSearchQuery,
  ChatSearchResult,
  ChatThread,
  MessagePageQuery,
  ReadAllAnswer,
  ReadRequest,
  ReadState,
} from 'cassy-shared/api';
import { z } from 'zod';
import {
  chatEdit,
  chatHide,
  chatMarkAllRead,
  chatMarkRead,
  chatMembers,
  chatMessageRoom,
  chatMessages,
  chatMessageVersions,
  chatPhases,
  chatPost,
  chatReact,
  chatRoom,
  chatRoomList,
  chatSearch,
  chatThreadMarkRead,
  chatThreadMessages,
  chatThreads,
  composeMessage,
} from '../../chat/rules.ts';
import type { RequestAuth } from '../session.ts';
import { answer, BadRequest, body, idParam, query } from '../shapes.ts';

const login = { config: { login: true } } as const;
const PAGE = 'before, after and limit (1-100) must be numbers.';
const TOO_LONG = 'That message is too long to send.';

/** The names a poster may mention in a room: its visible members, not themselves. */
async function mentionable(auth: RequestAuth, roomId: number): Promise<string[]> {
  return (await chatMembers(auth, roomId)).filter((m) => !m.mine).map((m) => m.name);
}

/** A message page query as the chat rules take it: before, after and limit, each null when not given. */
function range(q: z.output<typeof MessagePageQuery>) {
  return { beforeId: q.before ?? null, afterId: q.after ?? null, limit: q.limit ?? null };
}

/**
 * Registers the chat endpoints (rooms, messages, threads, reads, edits, hides, reactions and search). Every one needs a login.
 * @param api - The Fastify app; routes are registered under /api.
 */
export function chatRoutes(api: FastifyInstance): void {
  api.get('/chat/rooms', login, async (req) => answer(z.array(ChatRoom), await chatRoomList(req.auth)));

  api.get('/chat/rooms/:room', login, async (req) => {
    const room = idParam(req, 'room');
    const view = await chatRoom(req.auth, room);
    return answer(ChatRoomDetail, { room: view, members: await chatMembers(req.auth, room) });
  });

  api.get('/chat/rooms/:room/messages', login, async (req) => {
    const room = idParam(req, 'room');
    const q = query(req, MessagePageQuery, PAGE);
    return answer(z.array(ChatMessage), await chatMessages(req.auth, room, range(q)));
  });

  api.get('/chat/rooms/:room/phases', login, async (req) =>
    answer(z.array(ChatPhase), await chatPhases(req.auth, idParam(req, 'room'))),
  );

  api.post('/chat/rooms/:room/messages', login, async (req) => {
    const room = idParam(req, 'room');
    const post = body(req, ChatPostRequest, 'Send text, and optionally clientId, replyTo or threadRoot.');
    const message = composeMessage(post.text, await mentionable(req.auth, room));
    if (!message) throw new BadRequest(TOO_LONG);
    const id = await chatPost(req.auth, room, message.html, {
      clientId: post.clientId ?? null,
      replyToId: post.replyTo ?? null,
      threadRootId: post.threadRoot ?? null,
      mentions: message.mentions,
    });
    return answer(ChatPostAnswer, { id });
  });

  api.put('/chat/rooms/:room/read', login, async (req) => {
    const room = idParam(req, 'room');
    const read = body(req, ReadRequest, 'upTo must be a message id, or left out.');
    return answer(ReadState, await chatMarkRead(req.auth, room, read.upTo ?? null));
  });

  api.get('/chat/threads', login, async (req) => answer(z.array(ChatThread), await chatThreads(req.auth)));

  api.get('/chat/threads/:root/messages', login, async (req) => {
    const root = idParam(req, 'root');
    const q = query(req, MessagePageQuery, PAGE);
    return answer(z.array(ChatMessage), await chatThreadMessages(req.auth, root, range(q)));
  });

  api.put('/chat/threads/:root/read', login, async (req) => {
    const root = idParam(req, 'root');
    const read = body(req, ReadRequest, 'upTo must be a message id, or left out.');
    return answer(ReadState, await chatThreadMarkRead(req.auth, root, read.upTo ?? null));
  });

  api.put('/chat/messages/:id', login, async (req) => {
    const id = idParam(req, 'id');
    const edit = body(req, ChatEditRequest, 'Send the new text.');
    // The mentions come from the message's own room (never one the browser names).
    const room = await chatMessageRoom(req.auth, id);
    const message = composeMessage(edit.text, await mentionable(req.auth, room));
    if (!message) throw new BadRequest(TOO_LONG);
    return answer(ChatEditAnswer, { editedAt: await chatEdit(req.auth, id, message.html, message.mentions) });
  });

  api.get('/chat/messages/:id/versions', login, async (req) =>
    answer(z.array(ChatMessageVersion), await chatMessageVersions(req.auth, idParam(req, 'id'))),
  );

  // The same code for "no such message" and "not an editor": 403 tells nothing either way.
  api.put('/chat/messages/:id/hidden', { config: { login: true, refusals: { not_allowed: 403 } } }, async (req) => {
    const id = idParam(req, 'id');
    const hide = body(req, ChatHideRequest, 'Send hidden: true or false.');
    return answer(ChatHideAnswer, { hidden: await chatHide(req.auth, id, hide.hidden) });
  });

  api.put('/chat/messages/:id/reactions', login, async (req) => {
    const id = idParam(req, 'id');
    const react = body(req, ChatReactRequest, 'Send one emoji, and on: true or false.');
    return answer(ChatReactAnswer, { reactions: await chatReact(req.auth, id, react.emoji, react.on) });
  });

  // A game's own pages are public, so a refusal here says "not allowed", not "not found".
  const gameLevel = { config: { login: true, refusals: { not_allowed: 403 } } } as const;

  api.put('/games/:id/chat/read-all', gameLevel, async (req) =>
    answer(ReadAllAnswer, { rooms: await chatMarkAllRead(req.auth, idParam(req, 'id')) }),
  );

  api.get('/games/:id/chat/search', gameLevel, async (req) => {
    const game = idParam(req, 'id');
    const q = query(req, ChatSearchQuery, 'Search for 2 to 100 characters (q); before and limit (1-100) are numbers.');
    const found = await chatSearch(req.auth, game, q.q, { beforeId: q.before ?? null, limit: q.limit ?? null });
    return answer(z.array(ChatSearchResult), found);
  });
}
