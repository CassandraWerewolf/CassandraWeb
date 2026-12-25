// The live layer without a database (src/live/): who gets which event (the
// hub), reading the outbox once per event however it was noticed, catching a
// stream up, typing only where it may be seen (the presence-leak rules), and
// the stream and typing routes over real HTTP with fake procedures.
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import pino from 'pino';
import { LIVE_EVENTS, type LiveEventName } from 'cassy-shared/api';
import { buildApp } from '../../src/api/app.ts';
import type { AuthUser } from '../../src/auth/login.ts';
import type { ChatMessageRow } from '../../src/chat/rules.ts';
import { ProcRefusal, type callProc } from '../../src/db/callProc.ts';
import { LocalDoorbell } from '../../src/live/doorbell.ts';
import type { LiveEvent, TypingNote } from '../../src/live/events.ts';
import { LiveHub, type LiveConnection, type LiveFetch, type Viewer } from '../../src/live/hub.ts';
import { OutOfRange, Outbox } from '../../src/live/outbox.ts';
import { LiveService } from '../../src/live/service.ts';
import { fakeAuth } from '../support/fake-auth.ts';
import { openStream, type SseStream } from '../support/sse.ts';

const log = pino({ level: 'silent' });

const user = (id: number, level: 1 | 2 | 3 = 3): AuthUser => ({ id, name: `U${id}`, level });
const viewer = (id: number | null): Viewer => (id === null ? { user: null, account: 'guest' } : { user: user(id), account: 'player' });

function event(id: number, kind: LiveEvent['kind'], fields: Partial<LiveEvent> = {}): LiveEvent {
  return { id, kind, game_id: 1, room_id: null, root_id: null, message_id: null, order_id: null, seat_id: null, user_id: null, ...fields };
}

interface Sent {
  event: string;
  data: unknown;
  id: number | undefined;
}

function conn(id: string, who: number | null, room: number | null = null): LiveConnection & { sent: Sent[] } {
  const sent: Sent[] = [];
  return { id, viewer: viewer(who), room, ip: null, lastId: 0, sent, send: (event, data, eid) => sent.push({ event, data, id: eid }), close() {} };
}

function message(id: number, text = `m${id}`): ChatMessageRow {
  return {
    id, postTime: '2026-12-24T00:00:00Z', message: text, sender: 'player', authorName: 'Wolf 1', authorColor: '#000000', avatar: null,
    hidden: false, editedAt: null, versionsAvailable: false, replyTo: null, replyCount: 0, lastReplyAt: null, reactions: [], mentionsMe: false,
  };
}

/** Who may read which room / message, and whose orders concern whom. */
function fakeFetch(rules: { readers: Record<number, number[]>; concerns?: Record<number, boolean>; fail?: number }) {
  const calls: string[] = [];
  const fetch: LiveFetch = {
    async message(v, messageId) {
      calls.push(`message ${v.user?.id} ${messageId}`);
      if (v.user?.id === rules.fail) throw new Error('db down for this one');
      return v.user && (rules.readers[messageId] ?? []).includes(v.user.id) ? message(messageId) : null;
    },
    async orderConcerns(v) {
      calls.push(`orders ${v.user?.id}`);
      return Boolean(v.user && rules.concerns?.[v.user.id]);
    },
    async mayRead(v, roomId) {
      calls.push(`read ${v.user?.id} ${roomId}`);
      return Boolean(v.user && (rules.readers[roomId] ?? []).includes(v.user.id));
    },
  };
  return { fetch, calls };
}

const noRead = async () => [] as LiveEvent[];

describe('the hub: who gets which event', () => {
  it('a chat line goes only to those who may read it, fetched once per user (two tabs, one fetch)', async () => {
    const { fetch, calls } = fakeFetch({ readers: { 500: [1, 2] } });
    const hub = new LiveHub(fetch, log);
    const [a1, a2, b, c, guest] = [conn('a1', 1), conn('a2', 1), conn('b', 2), conn('c', 3), conn('g', null)];
    for (const x of [a1, a2, b, c, guest]) await hub.add(x, null, noRead);
    await hub.deliver([event(7, 'message', { room_id: 50, message_id: 500 })]);
    expect(a1.sent).toEqual([{ event: 'chat', id: 7, data: { kind: 'message', gameId: 1, roomId: 50, rootId: null, message: message(500) } }]);
    expect(a2.sent).toEqual(a1.sent);
    expect(b.sent).toHaveLength(1);
    expect(c.sent).toEqual([]);
    expect(guest.sent).toEqual([]);
    expect(calls.filter((x) => x.startsWith('message')).sort()).toEqual(['message 1 500', 'message 2 500', 'message 3 500']);
    // Every stream has moved on, sent something or not, so a reconnect resumes after 7.
    expect([a1, a2, b, c, guest].map((x) => x.lastId)).toEqual([7, 7, 7, 7, 7]);
  });

  it('a thread reply brings its first message too (its reply count changed)', async () => {
    const { fetch } = fakeFetch({ readers: { 501: [1], 400: [1] } });
    const hub = new LiveHub(fetch, log);
    const a = conn('a', 1);
    await hub.add(a, null, noRead);
    await hub.deliver([event(8, 'message', { room_id: 50, root_id: 400, message_id: 501 })]);
    expect(a.sent[0]?.data).toMatchObject({ rootId: 400, message: { id: 501 }, root: { id: 400 } });
  });

  it('edits, reactions and hiding arrive as the line now is', async () => {
    const { fetch } = fakeFetch({ readers: { 500: [1] } });
    const hub = new LiveHub(fetch, log);
    const a = conn('a', 1);
    await hub.add(a, null, noRead);
    await hub.deliver([event(9, 'edit', { message_id: 500 }), event(10, 'reaction', { message_id: 500 }), event(11, 'hide', { message_id: 500 })]);
    expect(a.sent.map((s) => [s.event, (s.data as { kind: string }).kind, s.id])).toEqual([
      ['chat', 'edit', 9],
      ['chat', 'reaction', 10],
      ['chat', 'hide', 11],
    ]);
  });

  it('a read pointer goes only to its own user, without asking the database', async () => {
    const { fetch, calls } = fakeFetch({ readers: {} });
    const hub = new LiveHub(fetch, log);
    const [mine, other] = [conn('m', 1), conn('o', 2)];
    for (const x of [mine, other]) await hub.add(x, null, noRead);
    await hub.deliver([event(12, 'read', { room_id: 50, user_id: 1 }), event(13, 'thread_read', { room_id: 50, root_id: 400, user_id: 1 })]);
    expect(mine.sent).toEqual([
      { event: 'read', id: 12, data: { gameId: 1, roomId: 50, rootId: null } },
      { event: 'read', id: 13, data: { gameId: 1, roomId: 50, rootId: 400 } },
    ]);
    expect(other.sent).toEqual([]);
    expect(calls).toEqual([]);
  });

  it('orders only to those they concern', async () => {
    const { fetch } = fakeFetch({ readers: {}, concerns: { 1: true } });
    const hub = new LiveHub(fetch, log);
    const [a, b, g] = [conn('a', 1), conn('b', 2), conn('g', null)];
    for (const x of [a, b, g]) await hub.add(x, null, noRead);
    await hub.deliver([event(14, 'order', { seat_id: 3, order_id: 9 }), event(15, 'order_lock', { seat_id: 3 })]);
    expect(a.sent).toEqual([
      { event: 'orders', id: 14, data: { gameId: 1 } },
      { event: 'orders', id: 15, data: { gameId: 1 } },
    ]);
    expect(b.sent).toEqual([]);
    expect(g.sent).toEqual([]);
  });

  it('a public game note goes to everyone, logged out too', async () => {
    const hub = new LiveHub(fakeFetch({ readers: {} }).fetch, log);
    const [a, g] = [conn('a', 1), conn('g', null)];
    for (const x of [a, g]) await hub.add(x, null, noRead);
    await hub.deliver([event(16, 'game', { game_id: 5 })]);
    expect([a.sent, g.sent]).toEqual([[{ event: 'game', id: 16, data: { gameId: 5 } }], [{ event: 'game', id: 16, data: { gameId: 5 } }]]);
  });

  it('a room setup note goes only to the tabs of the person it was written for, never to the public', async () => {
    const { fetch, calls } = fakeFetch({ readers: {} });
    const hub = new LiveHub(fetch, log);
    const [mine, again, other, g] = [conn('m', 1), conn('m2', 1), conn('o', 2), conn('g', null)];
    for (const x of [mine, again, other, g]) await hub.add(x, null, noRead);
    await hub.deliver([event(17, 'room', { game_id: 5, room_id: 50, user_id: 1 }), event(18, 'room', { game_id: 5, room_id: null, user_id: 1 })]);
    const want = [
      { event: 'rooms', id: 17, data: { gameId: 5, roomId: 50 } },
      { event: 'rooms', id: 18, data: { gameId: 5, roomId: null } },
    ];
    expect([mine.sent, again.sent]).toEqual([want, want]);
    expect([other.sent, g.sent]).toEqual([[], []]);
    expect(calls).toEqual([]);
  });

  it('one viewer failing does not stop the others', async () => {
    const { fetch } = fakeFetch({ readers: { 500: [1, 2] }, fail: 1 });
    const hub = new LiveHub(fetch, log);
    const [a, b] = [conn('a', 1), conn('b', 2)];
    for (const x of [a, b]) await hub.add(x, null, noRead);
    await hub.deliver([event(17, 'message', { message_id: 500 })]);
    expect(a.sent).toEqual([]);
    expect(b.sent).toHaveLength(1);
  });
});

describe('the hub: catching a stream up', () => {
  it('replays what it missed, then what arrived meanwhile, each once', async () => {
    const { fetch } = fakeFetch({ readers: { 500: [1], 501: [1], 502: [1] } });
    const hub = new LiveHub(fetch, log);
    const a = conn('a', 1);
    const missed = [event(20, 'message', { message_id: 500 }), event(21, 'message', { message_id: 501 })];
    // While it reads, 21 (again) and 22 arrive live.
    const read = async () => {
      await hub.deliver([missed[1]!, event(22, 'message', { message_id: 502 })]);
      return missed;
    };
    await hub.add(a, 19, read);
    expect(a.sent.map((s) => s.id)).toEqual([20, 21, 22]);
  });

  it('too far behind: reset, and it continues from now (a reconnect must not reset again)', async () => {
    const hub = new LiveHub(fakeFetch({ readers: {} }).fetch, log);
    const a = conn('a', 1);
    const tooOld = async () => {
      throw new OutOfRange();
    };
    await hub.add(a, 1, tooOld, () => 40);
    expect(a.sent).toEqual([{ event: 'reset', id: 40, data: {} }]);
    expect(a.lastId).toBe(40);
  });

  it('the outbox jumped: every stream resets to its newest event, even one that was ahead', async () => {
    const hub = new LiveHub(fakeFetch({ readers: {} }).fetch, log);
    const [a, b] = [conn('a', 1), conn('b', null)];
    for (const x of [a, b]) await hub.add(x, null, noRead);
    a.lastId = 900;
    hub.resetAll(12);
    expect([a.sent, b.sent]).toEqual([[{ event: 'reset', id: 12, data: {} }], [{ event: 'reset', id: 12, data: {} }]]);
    expect([a.lastId, b.lastId]).toEqual([12, 12]);
  });
});

describe('the hub: typing (no presence leaks)', () => {
  const note: TypingNote = { room: 651, name: 'Wolf 1', color: '#aa0000', stream: 'typist' };

  it('only streams with that room open, that may read it, and not the typist’s own', async () => {
    const { fetch } = fakeFetch({ readers: { 651: [1, 2, 9] } });
    const hub = new LiveHub(fetch, log);
    const reader = conn('r', 2, 651);
    const typistOwn = conn('typist', 9, 651);
    const typistOtherTab = conn('t2', 9, 651);
    const sameGameOtherRoom = conn('o', 1, 650);
    const otherGame = conn('x', 1, 700);
    const noRoomOpen = conn('n', 1, null);
    const notAReader = conn('nr', 3, 651);
    const guest = conn('g', null, 651);
    const all = [reader, typistOwn, typistOtherTab, sameGameOtherRoom, otherGame, noRoomOpen, notAReader, guest];
    for (const x of all) await hub.add(x, null, noRead);
    await hub.typing(note);
    expect(reader.sent).toEqual([{ event: 'typing', id: undefined, data: { roomId: 651, name: 'Wolf 1', color: '#aa0000' } }]);
    expect(typistOwn.sent).toEqual([]);
    for (const x of [sameGameOtherRoom, otherGame, noRoomOpen, notAReader, guest]) expect(x.sent).toEqual([]);
    // The typist's other tab shows it: the same person, by name, no user id travelled.
    expect(typistOtherTab.sent).toHaveLength(1);
  });

  it('checked at that moment: someone who just lost the room gets nothing', async () => {
    const rules = { readers: { 651: [2] } as Record<number, number[]> };
    const hub = new LiveHub(fakeFetch(rules).fetch, log);
    const reader = conn('r', 2, 651);
    await hub.add(reader, null, noRead);
    rules.readers[651] = [];
    await hub.typing(note);
    expect(reader.sent).toEqual([]);
  });
});

describe('the outbox', () => {
  it('a ring and the poll together hand each event on once', async () => {
    const rows = [event(1, 'game'), event(2, 'game'), event(3, 'game')];
    const seen: number[] = [];
    let reads = 0;
    const outbox = new Outbox({
      read: async (after) => {
        reads++;
        await new Promise((r) => setTimeout(r, 5));
        return after === null ? [] : rows.filter((r) => r.id > after);
      },
      onEvents: async (events) => void seen.push(...events.map((e) => e.id)),
      onReset: () => {},
      log,
      pollMs: 60_000,
    });
    await outbox.start();
    await Promise.all([outbox.check(), outbox.check(), outbox.check()]);
    await outbox.check();
    outbox.stop();
    expect(seen).toEqual([1, 2, 3]);
    expect(outbox.position).toBe(3);
    expect(reads).toBeLessThan(6);
  });

  it('starts after the newest event, not from the beginning', async () => {
    const seen: number[] = [];
    const outbox = new Outbox({
      read: async (after) => (after === null ? [event(40, 'game')] : after < 41 ? [event(41, 'game')] : []),
      onEvents: async (events) => void seen.push(...events.map((e) => e.id)),
      onReset: () => {},
      log,
      pollMs: 60_000,
    });
    await outbox.start();
    await outbox.check();
    outbox.stop();
    expect(seen).toEqual([41]);
  });

  it('out of range (a restored backup): every stream resets to the new newest, and it goes on from there', async () => {
    const resets: number[] = [];
    let jumped = false;
    const outbox = new Outbox({
      read: async (after) => {
        if (after === null) return [event(jumped ? 5 : 100, 'game')];
        if (after === 100) {
          jumped = true;
          throw new OutOfRange();
        }
        return [];
      },
      onEvents: async () => {},
      onReset: (position) => resets.push(position),
      log,
      pollMs: 60_000,
    });
    await outbox.start();
    await outbox.check();
    await outbox.check();
    outbox.stop();
    expect(resets).toEqual([5]);
    expect(outbox.position).toBe(5);
  });

  it('a jump found while the database stops answering: the reset waits until the newest can be read', async () => {
    const resets: number[] = [];
    let state: 'before' | 'jumped, down' | 'up' = 'before';
    const outbox = new Outbox({
      read: async (after) => {
        if (state === 'before') return after === null ? [event(100, 'game')] : [];
        if (state === 'jumped, down') {
          if (after === null) throw new Error('down');
          throw new OutOfRange();
        }
        return after === null ? [event(5, 'game')] : [];
      },
      onEvents: async () => {},
      onReset: (position) => resets.push(position),
      log,
      pollMs: 60_000,
    });
    await outbox.start();
    state = 'jumped, down';
    await outbox.check();
    expect(resets).toEqual([]);
    state = 'up';
    await outbox.check();
    outbox.stop();
    expect(resets).toEqual([5]);
    expect(outbox.position).toBe(5);
  });

  it('a database not answering at start: it keeps trying', async () => {
    let up = false;
    const outbox = new Outbox({
      read: async (after) => {
        if (!up) throw new Error('down');
        return after === null ? [event(7, 'game')] : [];
      },
      onEvents: async () => {},
      onReset: () => {},
      log,
      pollMs: 60_000,
    });
    await outbox.start();
    up = true;
    await outbox.check();
    outbox.stop();
    expect(outbox.position).toBe(7);
  });
});

// --- The routes, over HTTP -----------------------------------------------------

/** Fake procedures: an outbox in memory, user 3 reads message 500, typing names. */
function fakeProcs(outbox: LiveEvent[]) {
  const proc = (async (_account: string, name: string, params: unknown[]) => {
    switch (name) {
      case 'live_events_after': {
        const [after, limit] = params as [number | null, number];
        if (after === null) return outbox.slice(-1);
        const newest = outbox.at(-1)?.id ?? 0;
        if (after > newest || (outbox[0] && after + 1 < outbox[0].id)) throw new ProcRefusal(name, 'out_of_range');
        return outbox.filter((e) => e.id > after).slice(0, limit);
      }
      case 'live_message': {
        const [uid, mid] = params as [number, number];
        if (uid !== 3 || mid !== 500) return [];
        return [{
          id: 500, post_time: '2026-12-24T00:00:00Z', message: 'hi', sender: 'player', author_name: 'Wolf 1', author_color: '#000000', avatar: null,
          hidden: 0, edited_at: null, versions_available: 0, reply_to_id: null, reply_to_available: 0, reply_to_author: null, reply_to_message: null,
          reply_count: 0, last_reply_at: null, reactions: null, mentions_me: 0,
        }];
      }
      case 'perm_chat_room':
        return [{ game_id: 1, can_read: (params as number[])[0] === 3 || (params as number[])[0] === 5 ? 1 : 0 }];
      case 'live_typing_name': {
        const [uid, room] = params as [number, number];
        if (room === 99) throw new ProcRefusal(name, 'room_locked');
        return [{ name: `typist ${uid}`, color: '#123456' }];
      }
      case 'live_order_for':
        return [{ concerns: 0 }];
      default:
        return [];
    }
  }) as unknown as typeof callProc;
  return proc;
}

const open: { close(): Promise<void> }[] = [];
const streams: SseStream[] = [];
afterEach(async () => {
  // Every event any test received has the shape the apps expect (cassy-shared/api).
  for (const e of streams.flatMap((x) => x.events)) {
    const shape = LIVE_EVENTS[e.event as LiveEventName];
    expect(shape, `event ${e.event}`).toBeDefined();
    expect(shape.safeParse(e.data).error, `event ${e.event}`).toBeUndefined();
  }
  streams.splice(0).forEach((s) => s.close());
  for (const a of open.splice(0)) await a.close();
});

async function liveApp(outbox: LiveEvent[] = [event(1, 'game')], opts: { live?: boolean; auth?: ReturnType<typeof fakeAuth> } = {}) {
  const callProc = fakeProcs(outbox);
  const doorbell = new LocalDoorbell();
  const live = opts.live === false ? null : new LiveService({ doorbell, log, callProc, pollMs: 50 });
  const auth = opts.auth ?? fakeAuth();
  const app = buildApp({ logLevel: 'silent', trustProxy: false, liveRoutes: { heartbeatMs: 80, recheckMs: 80 } }, { callProc, auth, live });
  await app.listen({ port: 0, host: '127.0.0.1' });
  open.push(app);
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/api`;
  const stream = async (query = '', headers: Record<string, string> = {}) => {
    const s = await openStream(`${base}/live${query}`, headers);
    streams.push(s);
    return s;
  };
  return { app, live, base, stream, outbox, doorbell };
}

describe('GET /api/live', () => {
  it('a stream: the right headers, hello, then events with their ids, and heartbeats that carry the position', async () => {
    const { stream, live, outbox } = await liveApp();
    const s = await stream('', { cookie: 'who=player' });
    expect(s.status).toBe(200);
    expect(s.headers.get('content-type')).toBe('text/event-stream; charset=utf-8');
    expect(s.headers.get('x-accel-buffering')).toBe('no');
    expect(s.headers.get('cache-control')).toBe('no-store, no-transform');
    const hello = await s.next();
    expect(hello).toMatchObject({ event: 'hello', data: { position: 1 } });
    outbox.push(event(2, 'game', { game_id: 7 }), event(3, 'message', { message_id: 500, room_id: 50 }));
    live!.ring();
    expect(await s.next((e) => e.event === 'game')).toEqual({ event: 'game', id: '2', data: { gameId: 7 } });
    expect(await s.next((e) => e.event === 'chat')).toMatchObject({ id: '3', data: { message: { id: 500, authorName: 'Wolf 1' } } });
    expect(await s.next((e) => e.event === 'ping')).toEqual({ event: 'ping', id: '3', data: {} });
  });

  it('without a ring, the poll still brings it', async () => {
    const { stream, outbox } = await liveApp();
    const s = await stream('');
    await s.next();
    outbox.push(event(2, 'game', { game_id: 7 }));
    expect(await s.next((e) => e.event === 'game', 1000)).toMatchObject({ id: '2' });
  });

  it('resumes after Last-Event-ID (before ?after=), and resets when too far behind', async () => {
    const { stream } = await liveApp([event(5, 'game', { game_id: 1 }), event(6, 'game', { game_id: 2 }), event(7, 'game', { game_id: 3 })]);
    const s = await stream('?after=5', { 'last-event-id': '6' });
    expect((await s.next((e) => e.event === 'game')).id).toBe('7');
    expect(await s.during(150, (e) => e.event === 'game')).toEqual([]);
    const old = await stream('?after=1');
    // It continues from the newest event, and its heartbeats say so: a reconnect won't reset again.
    expect(await old.next((e) => e.event === 'reset')).toEqual({ event: 'reset', id: '7', data: {} });
    expect(await old.next((e) => e.event === 'ping')).toEqual({ event: 'ping', id: '7', data: {} });
  });

  it('logged out: public game notes only, never chat', async () => {
    const { stream, live, outbox } = await liveApp();
    const s = await stream('');
    await s.next();
    outbox.push(event(2, 'message', { message_id: 500 }), event(3, 'game', { game_id: 4 }));
    live!.ring();
    expect(await s.next((e) => e.event !== 'ping')).toMatchObject({ event: 'game', id: '3' });
  });

  it('off without cassy_live: 503', async () => {
    const { base } = await liveApp([], { live: false });
    const res = await fetch(`${base}/live`);
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ error: 'live_off' });
  });

  it('at most 10 streams per user', async () => {
    const { stream } = await liveApp();
    for (let i = 0; i < 10; i++) expect((await stream('', { cookie: 'who=player' })).status).toBe(200);
    const extra = await stream('', { cookie: 'who=player' });
    expect(extra.status).toBe(429);
    expect((await stream('', { cookie: 'who=admin' })).status).toBe(200);
  });

  it('a login that ends closes the stream, after telling it', async () => {
    const auth = fakeAuth();
    let loggedIn = true;
    const resolve = auth.resolveSession;
    auth.resolveSession = async (cookies, ip) => (loggedIn ? resolve(cookies, ip) : { user: null, token: null, cookies: [] });
    const { stream } = await liveApp([event(1, 'game')], { auth });
    const s = await stream('', { cookie: 'who=player' });
    await s.next();
    loggedIn = false;
    expect(await s.next((e) => e.event === 'login', 1000)).toEqual({ event: 'login', id: undefined, data: {} });
  });

  it('closing the app ends open streams instead of waiting for them', async () => {
    const { app, stream } = await liveApp();
    const s = await stream('', { cookie: 'who=player' });
    await s.next();
    const started = Date.now();
    await app.close();
    open.splice(open.indexOf(app), 1);
    expect(Date.now() - started).toBeLessThan(2000);
  });
});

describe('POST /api/live/typing', () => {
  const post = (base: string, body: unknown, who = 'player') =>
    fetch(`${base}/live/typing`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-cassy-request': '1', cookie: `who=${who}` }, body: JSON.stringify(body) });

  it('reaches another reader with that room open, under the room’s name; at most one every 2 seconds', async () => {
    const { base, stream } = await liveApp();
    const reader = await stream('?room=651', { cookie: 'who=player' });
    const hello = (await reader.next()).data as { stream: string };
    expect((await post(base, { room: 651, stream: 'someone-else' }, 'admin')).status).toBe(204);
    expect(await reader.next((e) => e.event === 'typing')).toEqual({ event: 'typing', id: undefined, data: { roomId: 651, name: 'typist 1', color: '#123456' } });
    expect((await post(base, { room: 651, stream: 'someone-else' }, 'admin')).status).toBe(204);
    expect(await reader.during(150, (e) => e.event === 'typing')).toEqual([]);
    expect(hello.stream).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('refused when you may not post there, and for logged-out visitors', async () => {
    const { base } = await liveApp();
    const res = await post(base, { room: 99, stream: 's' });
    expect(res.status).toBe(403);
    expect(await res.json()).toMatchObject({ error: 'room_locked' });
    expect((await post(base, { room: 651, stream: 's' }, 'nobody')).status).toBe(401);
    expect((await post(base, { room: 'x' }, 'player')).status).toBe(400);
  });
});
