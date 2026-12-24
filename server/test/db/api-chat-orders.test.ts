// The chat and order endpoints (step 5.1) through the real HTTP app, the real
// login (POST /api/login, real cookies), the session hook's choice of
// database account, and the real procedures, on the test data only.
//
// The permission matrix: every endpoint, called as each kind of viewer, gives
// the status the rules say (docs/rebuild/api.md): 404 for anything you may not
// see, 403 for what you see but may not do, 401 logged out or blocked.
// Test data: game 530, users 1010-1018, rooms 660-662 (fixtures.sql).
import type { AddressInfo } from 'node:net';
import { LIVE_EVENTS, type LiveEventName } from 'cassy-shared/api';
import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { LocalDoorbell } from '../../src/live/doorbell.ts';
import { LiveService } from '../../src/live/service.ts';
import { php } from '../support/php-reference.ts';
import { openStream } from '../support/sse.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const V = {
  mod: 1010,
  player: 1011,
  first: 1012,
  second: 1013,
  hidden: 1014,
  outsider: 1015,
  staff: 1016,
  admin: 1017,
} as const;
type Viewer = keyof typeof V | 'out' | 'blocked';
const VIEWERS: Viewer[] = ['out', 'blocked', 'outsider', 'player', 'first', 'second', 'hidden', 'mod', 'staff', 'admin'];
const NAMES: Record<number, string> = {
  1010: 'ApiMod',
  1011: 'ApiPlayer',
  1012: 'ApiFirst',
  1013: 'ApiSecond',
  1014: 'ApiHidden',
  1015: 'ApiOutsider',
  1016: 'ApiStaff',
  1017: 'ApiAdmin',
  1018: 'ApiBlocked',
};
const BLOCKED = 1018;
const GAME = 530;
const TOWN = 660;
const SECRET = 661;
const SUB = 662;
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };

const app = buildApp({ logLevel: 'silent', trustProxy: false }, {
  live: null,
  refreshAvatar: async () => ({ result: 'unchanged', file: null }),
});
const cookies = new Map<Viewer, string>();

async function login(id: number): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: NAMES[id], password: PW, remember: false } });
  expect(res.statusCode, `login ${NAMES[id]}`).toBe(200);
  const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
  return `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`;
}

/** The blocked viewer: logged in while allowed, then blocked (each request logs it out, so log in again first). */
async function blockedCookie(): Promise<string> {
  await rootQuery('UPDATE Users SET level = 3 WHERE id = ?', [BLOCKED]);
  const cookie = await login(BLOCKED);
  await rootQuery('UPDATE Users SET level = 0 WHERE id = ?', [BLOCKED]);
  return cookie;
}

async function call(who: Viewer, method: string, url: string, payload?: unknown) {
  const cookie = who === 'out' ? undefined : who === 'blocked' ? await blockedCookie() : cookies.get(who);
  return app.inject({
    method: method as 'GET',
    url: `/api${url}`,
    headers: { ...(method === 'GET' ? {} : JS), ...(cookie ? { cookie } : {}) },
    ...(payload === undefined ? {} : { payload: payload as object }),
  });
}

/** Expected statuses: listed viewers, the rest `others`; logged out and blocked are always 401. */
function expectations(listed: Partial<Record<Viewer, number>>, others: number): Record<Viewer, number> {
  return Object.fromEntries(VIEWERS.map((v) => [v, v === 'out' || v === 'blocked' ? 401 : listed[v] ?? others])) as Record<Viewer, number>;
}
const readersOfTown = { player: 200, second: 200, hidden: 200, mod: 200 };

let editable = 0;
afterAll(() => app.close());

describe.runIf(withFixtures)('the chat and order endpoints, as each kind of viewer', () => {
  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ?, level = IF(id = 1016, 2, IF(id = 1017, 1, 3)) WHERE id BETWEEN 1010 AND 1018', [
      php.bcrypt_y.hash,
    ]);
    for (const [name, id] of Object.entries(V)) cookies.set(name as Viewer, await login(id));
    // A message the player may still edit (5 minutes).
    const res = await call('player', 'POST', `/chat/rooms/${TOWN}/messages`, { text: 'edit me' });
    editable = res.json().id;
  });

  // [name, method, url, body, expected]
  const MATRIX: [string, string, () => string, unknown, Record<Viewer, number>][] = [
    ['chat list', 'GET', () => '/chat/rooms', undefined, expectations({}, 200)],
    ['a room', 'GET', () => `/chat/rooms/${TOWN}`, undefined, expectations(readersOfTown, 404)],
    ['a secret room', 'GET', () => `/chat/rooms/${SECRET}`, undefined, expectations({ player: 200, mod: 200 }, 404)],
    ['messages', 'GET', () => `/chat/rooms/${SECRET}/messages`, undefined, expectations({ player: 200, mod: 200 }, 404)],
    ['phases', 'GET', () => `/chat/rooms/${TOWN}/phases`, undefined, expectations(readersOfTown, 404)],
    ['post', 'POST', () => `/chat/rooms/${TOWN}/messages`, { text: 'matrix post' }, expectations(readersOfTown, 404)],
    ['mark read', 'PUT', () => `/chat/rooms/${TOWN}/read`, {}, expectations(readersOfTown, 404)],
    ['threads', 'GET', () => '/chat/threads', undefined, expectations({}, 200)],
    ['a thread', 'GET', () => '/chat/threads/66001/messages', undefined, expectations(readersOfTown, 404)],
    ['thread read', 'PUT', () => '/chat/threads/66001/read', {}, expectations(readersOfTown, 404)],
    ['edit', 'PUT', () => `/chat/messages/${editable}`, { text: 'edited in the matrix' },
      expectations({ player: 200, second: 403, hidden: 403, mod: 403 }, 404)],
    ['versions', 'GET', () => `/chat/messages/${editable}/versions`, undefined, expectations({ mod: 200 }, 404)],
    ['hide', 'PUT', () => '/chat/messages/66002/hidden', { hidden: false }, expectations({ mod: 200 }, 403)],
    ['react', 'PUT', () => '/chat/messages/66001/reactions', { emoji: '👍', on: true },
      expectations({ player: 200, second: 200, mod: 200, hidden: 403 }, 404)],
    // A replaced player still takes part in the game's chat (can_use_game_chat); no room of theirs moves.
    ['mark all read', 'PUT', () => `/games/${GAME}/chat/read-all`, {}, expectations({ ...readersOfTown, first: 200 }, 403)],
    ['search', 'GET', () => `/games/${GAME}/chat/search?q=hello`, undefined, expectations({ mod: 200 }, 403)],
    ['order form', 'GET', () => `/games/${GAME}/orders`, undefined, expectations({ player: 200, second: 200, hidden: 200 }, 403)],
    ['order history', 'GET', () => `/games/${GAME}/orders/history`, undefined, expectations({ player: 200, second: 200, hidden: 200 }, 403)],
    ['order lock', 'PUT', () => `/games/${GAME}/orders/lock`, { locked: false }, expectations({ player: 200, second: 200, hidden: 200 }, 403)],
    ['order log', 'GET', () => `/games/${GAME}/orders/log`, undefined, expectations({ mod: 200 }, 404)],
    ['order setup', 'GET', () => `/games/${GAME}/orders/setup`, undefined, expectations({ mod: 200 }, 404)],
    ['order setup save', 'PUT', () => `/games/${GAME}/orders/setup`,
      { seats: [{ seatId: 53003, actions: '', targetType: 'none', noteAllowed: false, groupName: null }] },
      expectations({ mod: 200 }, 404)],
    ['avatar refresh', 'POST', () => '/me/avatar/refresh', {}, expectations({}, 200)],
  ];

  it.each(MATRIX)('%s', async (_name, method, url, payload, expected) => {
    const got: Partial<Record<Viewer, number>> = {};
    for (const who of VIEWERS) got[who] = (await call(who, method, url(), payload)).statusCode;
    expect(got).toEqual(expected);
  });
});

describe.runIf(withFixtures)('what the endpoints answer', () => {
  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ?, level = IF(id = 1016, 2, IF(id = 1017, 1, 3)) WHERE id BETWEEN 1010 AND 1018', [
      php.bcrypt_y.hash,
    ]);
    for (const [name, id] of Object.entries(V)) if (!cookies.has(name as Viewer)) cookies.set(name as Viewer, await login(id));
  });

  it('the chat list holds your rooms only', async () => {
    const rooms = async (who: Viewer) =>
      ((await call(who, 'GET', '/chat/rooms')).json() as { roomId: number }[]).map((r) => r.roomId).filter((r) => r >= 660 && r <= 662);
    expect((await rooms('player')).sort()).toEqual([TOWN, SECRET, SUB]);
    expect(await rooms('hidden')).toEqual([TOWN]);
    expect(await rooms('first')).toEqual([]);
    expect(await rooms('outsider')).toEqual([]);
  });

  it('a room shows its members, never the hidden one; the replacement as "replacing"', async () => {
    const res = await call('player', 'GET', `/chat/rooms/${TOWN}`);
    const { room, members } = res.json() as { room: { roomName: string }; members: { name: string; replacing: string | null }[] };
    expect(room.roomName).toBe('Api town');
    expect(members.map((m) => m.name).sort()).toEqual(['ApiMod', 'ApiPlayer', 'ApiSecond']);
    expect(members.find((m) => m.name === 'ApiSecond')?.replacing).toBe('ApiFirst');
  });

  it('phases: Night 0 left out; a sub-thread uses its main game', async () => {
    const want = [
      { phase: 'day', day: 1, startedAt: expect.stringMatching(/^2026-01-02T0[56]:00:00/) },
      { phase: 'night', day: 1, startedAt: expect.stringMatching(/^2026-01-02T1[78]:00:00/) },
      { phase: 'day', day: 2, startedAt: expect.stringMatching(/^2026-01-03T0[56]:00:00/) },
    ];
    expect((await call('player', 'GET', `/chat/rooms/${TOWN}/phases`)).json()).toEqual(want);
    expect((await call('player', 'GET', `/chat/rooms/${SUB}/phases`)).json()).toEqual(want);
  });

  it('a post: formatted, cleaned, a mention marked, the same id on a resend', async () => {
    const text = '**look** @ApiSecond <img src=x onerror=alert(1)>';
    const first = await call('player', 'POST', `/chat/rooms/${TOWN}/messages`, { text, clientId: 'api-test-1' });
    expect(first.statusCode).toBe(200);
    const again = await call('player', 'POST', `/chat/rooms/${TOWN}/messages`, { text, clientId: 'api-test-1' });
    expect(again.json()).toEqual(first.json());
    const page = (await call('second', 'GET', `/chat/rooms/${TOWN}/messages?after=${first.json().id - 1}&limit=1`)).json();
    expect(page).toHaveLength(1);
    expect(page[0].message).toBe('<b>look</b> <span class="mention">@ApiSecond</span> ');
    expect(page[0].mentionsMe).toBe(true);
    expect(page[0].authorName).toBe('ApiPlayer');
  });

  it('a hidden member posts with no name shown', async () => {
    const id = (await call('hidden', 'POST', `/chat/rooms/${TOWN}/messages`, { text: 'boo' })).json().id;
    const [m] = (await call('player', 'GET', `/chat/rooms/${TOWN}/messages?after=${id - 1}&limit=1`)).json();
    expect(m).toMatchObject({ id, authorName: null });
    expect(m).not.toHaveProperty('userId');
  });

  it("can't post: the reason is the code, with a sentence", async () => {
    await rootQuery("UPDATE Chat_rooms SET `lock` = 'On' WHERE id = ?", [SECRET]);
    try {
      const res = await call('player', 'POST', `/chat/rooms/${SECRET}/messages`, { text: 'locked out' });
      expect(res.statusCode).toBe(403);
      expect(res.json()).toEqual({ error: 'room_locked', message: 'This room is locked.' });
    } finally {
      await rootQuery("UPDATE Chat_rooms SET `lock` = 'Off' WHERE id = ?", [SECRET]);
    }
  });

  it('edit: your own, then the moderator sees the earlier version', async () => {
    const id = (await call('player', 'POST', `/chat/rooms/${TOWN}/messages`, { text: 'tpyo' })).json().id;
    const edit = await call('player', 'PUT', `/chat/messages/${id}`, { text: 'typo @ApiMod' });
    expect(edit.json().editedAt).toEqual(expect.any(String));
    expect((await call('player', 'PUT', `/chat/messages/${id}`, { text: 'typo @ApiMod' })).json()).toEqual({ editedAt: null });
    expect((await call('mod', 'GET', `/chat/messages/${id}/versions`)).json()).toEqual([
      { message: 'tpyo', replacedAt: expect.any(String) },
    ]);
    const res = await call('second', 'PUT', `/chat/messages/${id}`, { text: 'mine now' });
    expect(res.json()).toEqual({ error: 'not_yours', message: 'You can only edit your own messages.' });
  });

  it('hide and show; a reaction', async () => {
    expect((await call('mod', 'PUT', '/chat/messages/66002/hidden', { hidden: true })).json()).toEqual({ hidden: true });
    const [hidden] = (await call('player', 'GET', `/chat/rooms/${TOWN}/messages?after=66001&before=66003`)).json();
    expect(hidden).toMatchObject({ id: 66002, hidden: true, message: null, authorName: null });
    expect((await call('mod', 'PUT', '/chat/messages/66002/hidden', { hidden: false })).json()).toEqual({ hidden: false });
    const r = await call('second', 'PUT', '/chat/messages/66001/reactions', { emoji: '🐺', on: true });
    expect(r.json().reactions).toContainEqual({ emoji: '🐺', count: 1, names: ['ApiSecond'], mine: true });
  });

  it('search and mark-all-read: the game is public, so 403, not 404', async () => {
    const res = await call('player', 'GET', `/games/${GAME}/chat/search?q=hello`);
    expect(res.statusCode).toBe(403);
    expect(res.json().error).toBe('not_allowed');
    expect((await call('first', 'PUT', `/games/${GAME}/chat/read-all`, {})).json()).toEqual({ rooms: 0 });
    expect((await call('outsider', 'PUT', `/games/${GAME}/chat/read-all`, {})).statusCode).toBe(403);
    const found = (await call('mod', 'GET', `/games/${GAME}/chat/search?q=town hello`)).json();
    expect(found.map((f: { id: number }) => f.id)).toContain(66001);
  });

  it('orders: the form, an order posted to a room, the history; the replaced player has no seat', async () => {
    const form = (await call('player', 'GET', `/games/${GAME}/orders`)).json();
    expect(form.view).toMatchObject({ actions: ['Kill'], targetType: 'alive', noteAllowed: true, alive: true });
    expect(form.rooms.map((r: { roomId: number }) => r.roomId).sort()).toEqual([TOWN, SECRET]);
    const target = form.targets.find((t: { name: string }) => t.name === 'ApiSecond');
    const res = await call('player', 'POST', `/games/${GAME}/orders`, {
      action: 'Kill',
      target: target.targetId,
      note: '<b>now</b><script>x</script>',
      rooms: [SECRET],
    });
    expect(res.statusCode).toBe(200);
    const posted = res.json();
    expect(posted.messages).toEqual([{ roomId: SECRET, messageId: expect.any(Number) }]);
    const line = (await call('mod', 'GET', `/chat/rooms/${SECRET}/messages?after=${posted.messages[0].messageId - 1}&limit=1`)).json();
    expect(line[0].id).toBe(posted.messages[0].messageId);
    const today = (await call('player', 'GET', `/games/${GAME}/orders`)).json().today;
    expect(today[0]).toMatchObject({ action: 'Kill', target: 'ApiSecond', note: '<b>now</b>', mine: true });
    expect((await call('player', 'GET', `/games/${GAME}/orders/history`)).json()[0]).toMatchObject({ id: posted.orderId });
    const log = (await call('mod', 'GET', `/games/${GAME}/orders/log?day=2`)).json();
    expect(log.map((o: { id: number }) => o.id)).toContain(posted.orderId);

    const first = await call('first', 'GET', `/games/${GAME}/orders`);
    expect(first.json()).toEqual({ error: 'no_seat', message: "You aren't playing in this game." });
    const bad = await call('second', 'POST', `/games/${GAME}/orders`, { action: 'Kill', target: target.targetId });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error).toBe('bad_action');
  });

  it('a post through the endpoint reaches another viewer on the live stream', async () => {
    const live = new LiveService({ doorbell: new LocalDoorbell(), log: pino({ level: 'silent' }), pollMs: 60_000 });
    const liveApp = buildApp({ logLevel: 'silent', trustProxy: false }, { live });
    await liveApp.listen({ port: 0, host: '127.0.0.1' });
    const base = `http://127.0.0.1:${(liveApp.server.address() as AddressInfo).port}/api`;
    const stream = await openStream(`${base}/live?room=${TOWN}`, { cookie: cookies.get('second')! });
    try {
      await stream.next((e) => e.event === 'hello');
      const res = await fetch(`${base}/chat/rooms/${TOWN}/messages`, {
        method: 'POST',
        headers: { ...JS, 'content-type': 'application/json', cookie: cookies.get('player')! },
        body: JSON.stringify({ text: 'live from the endpoint' }),
      });
      const { id } = (await res.json()) as { id: number };
      const got = await stream.next((e) => e.event === 'chat' && (e.data as { message: { id: number } }).message.id === id, 1000);
      expect(LIVE_EVENTS[got.event as LiveEventName].safeParse(got.data).success).toBe(true);
      expect((got.data as { message: { message: string } }).message.message).toBe('live from the endpoint');
    } finally {
      stream.close();
      await liveApp.close();
    }
  });
});
