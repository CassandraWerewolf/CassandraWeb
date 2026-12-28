// The live stream and typing (step 4.7; plan "Live chat and live updates"):
//   GET  /api/live?after=<id>&room=<room>   Server-Sent Events, for anyone
//   POST /api/live/typing {room, stream}    you're typing in a room (logged in)
//
// The stream's events (data is JSON):
//   hello   {stream, position}   first; `stream` identifies this stream (typing)
//   chat    {kind, gameId, roomId, rootId, message, root?}   a line as you see it
//   read    {gameId, roomId, rootId}   your read pointer moved (your tabs only)
//   orders  {gameId}             orders that concern you changed
//   game    {gameId}             a public game page changed
//   typing  {roomId, name, color}   only for the room open (room=)
//   reset   {}                   too far behind: reload everything
//   login   {}                   your login changed or ended: reload who you are
//   ping    {}                   every 25 s, keeps the connection open
// Each event from the outbox (and each ping) carries its id, so the browser's
// automatic reconnect (Last-Event-ID) resumes exactly where it stopped.
// Switching rooms reconnects with the new room= (Todd, 2026-12-24), so the
// open room travels with the stream and no API copy needs another's state.

import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { TypingRequest } from 'cassy-shared/api';
import { z } from 'zod';
import { ProcRefusal, callProc as realCallProc } from '../db/callProc.ts';
import { apiError } from '../api/errors.ts';
import type { AuthLib } from '../api/session.ts';
import type { LiveConnection } from './hub.ts';
import type { LiveService } from './service.ts';

/** How often a ping goes to each stream, in ms. */
export const HEARTBEAT_MS = 25_000;
/** How often each stream's login is checked again, in ms. */
export const RECHECK_MS = 60_000;
/** Streams per user, and per address when logged out. */
export const MAX_PER_USER = 10;
/** The most streams from one address when logged out (see {@link MAX_PER_USER}). */
export const MAX_PER_ADDRESS = 20;
/** A stream that falls this far behind (bytes not yet sent) is closed; it reconnects. */
const MAX_BUFFERED = 1_000_000;
const TYPING_EVERY_MS = 2000;

const StreamQuery = z.object({
  after: z.coerce.number().int().min(0).optional(),
  room: z.coerce.number().int().positive().optional(),
});

/** Timings and a stand-in callProc, for tests. */
export interface LiveRouteOptions {
  heartbeatMs?: number;
  recheckMs?: number;
  callProc?: typeof realCallProc;
}

/**
 * Registers GET /api/live (the Server-Sent Events stream) and POST /api/live/typing.
 *
 * @param api - The Fastify app.
 * @param live - The live layer, or null when it is off (the stream answers 503 live_off).
 * @param auth - The login library, to check each stream's login again.
 * @param opts - Timings and stand-ins for tests.
 */
export function liveRoutes(api: FastifyInstance, live: LiveService | null, auth: AuthLib, opts: LiveRouteOptions = {}): void {
  const callProc = opts.callProc ?? realCallProc;
  const lastTyping = new Map<number, number>();

  // The live stream: Server-Sent Events (hello, chat, read, orders, game, typing, reset, login, ping).
  api.get('/live', { config: { public: true } }, async (req, reply) => {
    if (!live) return reply.code(503).send(apiError('live_off', 'Live updates are off on this server.'));
    const query = StreamQuery.safeParse(req.query);
    if (!query.success) return reply.code(400).send(apiError('bad_request', 'after and room must be ids.'));
    const header = req.headers['last-event-id'];
    const fromHeader = typeof header === 'string' && /^\d{1,15}$/.test(header) ? Number(header) : undefined;
    const after = fromHeader ?? query.data.after ?? null;

    const { user, ip } = req.auth;
    const mine = live.hub.connections().filter((c) => (user ? c.viewer.user?.id === user.id : !c.viewer.user && c.ip === ip));
    if (mine.length >= (user ? MAX_PER_USER : MAX_PER_ADDRESS)) {
      return reply.code(429).send(apiError('too_many_streams', 'Too many live connections open. Close some tabs and try again.'));
    }

    // From here the stream is written by hand. Keep the headers the session
    // hook set (a refreshed or deleted login cookie).
    reply.hijack();
    const res = reply.raw;
    const kept = Object.entries(reply.getHeaders()).filter((h): h is [string, string | number | string[]] => h[1] !== undefined);
    res.writeHead(200, {
      ...Object.fromEntries(kept),
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      // Any proxy that buffers: send each event at once, don't collect them.
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 3000\n\n');

    let closed = false;
    const conn: LiveConnection = {
      id: randomUUID(),
      viewer: { user, account: req.auth.account },
      room: query.data.room ?? null,
      ip,
      lastId: after ?? live.outbox.position,
      send(event, data, id) {
        if (closed) return;
        res.write(`event: ${event}\n${id === undefined ? '' : `id: ${id}\n`}data: ${JSON.stringify(data)}\n\n`);
        if (res.writableLength > MAX_BUFFERED) conn.close();
      },
      close() {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        clearInterval(recheck);
        live.hub.remove(conn);
        res.end();
      },
    };
    const heartbeat = setInterval(() => conn.send('ping', {}, conn.lastId), opts.heartbeatMs ?? HEARTBEAT_MS);
    // The login behind a stream is checked again once a minute: logged out
    // elsewhere, blocked or expired ends it (the page reconnects as it is now).
    const recheck = setInterval(() => {
      void auth
        .resolveSession(req.cookies, ip)
        .then((s) => {
          const now = s.user && s.user.level !== 0 ? s.user : null;
          if ((now?.id ?? null) !== (user?.id ?? null) || (now && user && now.level !== user.level)) {
            conn.send('login', {});
            conn.close();
          }
        })
        .catch(() => {});
    }, opts.recheckMs ?? RECHECK_MS);
    req.raw.on('close', () => conn.close());

    conn.send('hello', { stream: conn.id, position: live.outbox.position });
    await live.hub.add(conn, after, live.read, () => live.outbox.position);
  });

  // Tells the room you're typing (204; at most every 2 seconds).
  api.post('/live/typing', { config: { login: true } }, async (req, reply) => {
    if (!live) return reply.code(503).send(apiError('live_off', 'Live updates are off on this server.'));
    const body = TypingRequest.safeParse(req.body);
    if (!body.success) return reply.code(400).send(apiError('bad_request', 'Send room (an id) and stream.'));
    const user = req.auth.user!;
    // At most one note every 2 seconds per user (per API copy).
    const now = Date.now();
    if (now - (lastTyping.get(user.id) ?? 0) < TYPING_EVERY_MS) return reply.code(204).send();
    lastTyping.set(user.id, now);
    if (lastTyping.size > 10_000) lastTyping.clear();
    let rows;
    try {
      rows = await callProc(req.auth.account, 'live_typing_name', [user.id, body.data.room]);
    } catch (err) {
      if (err instanceof ProcRefusal) return reply.code(403).send(apiError(err.code, "You can't post in this room now."));
      throw err;
    }
    const row = rows[0] as { name?: unknown; color?: unknown } | undefined;
    if (!row || typeof row.name !== 'string') return reply.code(403).send(apiError('not_member', "You can't post in this room now."));
    live.typing({ room: body.data.room, name: row.name, color: typeof row.color === 'string' ? row.color : null, stream: body.data.stream });
    return reply.code(204).send();
  });
}
