// Guests (issue #68): people a game's moderators let into chat rooms without a
// seat, such as a mentor. Through the real HTTP app, real logins and the real
// procedures, on the test data only (fixtures.sql: users 1160-1165, games
// 760-761, rooms 7600-7601). The tests run in order and build on each other.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = { mod: 1160, a: 1161, b: 1162, mentor: 1163, other: 1164, out: 1165 } as const;
type Who = keyof typeof U;
const NAMES: Record<number, string> = { 1160: 'GuMod', 1161: 'GuA', 1162: 'GuB', 1163: 'GuMentor', 1164: 'GuOther', 1165: 'GuOut' };
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };
const MOD_CHAT = 7600;
const WOLVES = 7601;

const app = buildApp({ logLevel: 'silent', trustProxy: false }, {
  live: null,
  refreshAvatar: async () => ({ result: 'unchanged', file: null }),
  checkThread: async () => 'found',
  checkUser: async () => ({ kind: 'unknown' }),
});
const cookies = new Map<Who, string>();
afterAll(() => app.close());

type Method = 'GET' | 'PUT' | 'POST' | 'DELETE';
async function call(who: Who, method: Method, url: string, payload?: object) {
  return app.inject({
    method,
    url: `/api${url}`,
    headers: { ...(method === 'GET' ? {} : JS), cookie: cookies.get(who)! },
    ...(payload ? { payload } : method === 'GET' || method === 'DELETE' ? {} : { payload: {} }),
  });
}

async function expectStatus(res: Awaited<ReturnType<typeof call>>, status: number, error?: string) {
  expect(res.statusCode, res.body).toBe(status);
  if (error) expect(res.json().error).toBe(error);
}

const guestsOf = async (game: number) =>
  (await rootQuery<{ user_id: number }>('SELECT user_id FROM Guests WHERE game_id = ? ORDER BY user_id', [game])).map((r) => r.user_id);
const personPlaces = async (user: number) =>
  rootQuery<{ id: number; room_id: number; alias: string | null }>('SELECT id, room_id, alias FROM Chat_users WHERE user_id = ? ORDER BY room_id', [user]);

describe.runIf(withFixtures)('guests in chat rooms (issue #68)', () => {
  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 1160 AND 1165', [php.bcrypt_y.hash]);
    for (const who of Object.keys(U) as Who[]) {
      const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: NAMES[U[who]], password: PW, remember: false } });
      expect(res.statusCode, `login ${who}`).toBe(200);
      const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
      cookies.set(who, `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`);
    }
  });

  it('before being a guest, the mentor may not open the game\'s rooms', async () => {
    await expectStatus(await call('mentor', 'GET', `/chat/rooms/${MOD_CHAT}`), 404, 'not_allowed');
  });

  it('only the game\'s editors set the guest list', async () => {
    await expectStatus(await call('a', 'PUT', '/games/760/guests', { userIds: [U.mentor] }), 403, 'not_editor');
    await expectStatus(await call('out', 'PUT', '/games/760/guests', { userIds: [U.mentor] }), 403, 'not_editor');
    expect(await guestsOf(760)).toEqual([]);
  });

  it('a moderator or a player of the game can\'t be a guest; nor can someone who isn\'t a user', async () => {
    await expectStatus(await call('mod', 'PUT', '/games/760/guests', { userIds: [U.mentor, U.a] }), 409, 'bad_guest');
    await expectStatus(await call('mod', 'PUT', '/games/760/guests', { userIds: [U.mod] }), 409, 'bad_guest');
    await expectStatus(await call('mod', 'PUT', '/games/760/guests', { userIds: [99999999] }), 400, 'bad_user');
    expect(await guestsOf(760)).toEqual([]);
  });

  it('the moderator adds two guests; the game page lists them apart from the other posters', async () => {
    await expectStatus(await call('mod', 'PUT', '/games/760/guests', { userIds: [U.mentor, U.other] }), 200);
    expect(await guestsOf(760)).toEqual([U.mentor, U.other]);
    const res = await call('a', 'GET', '/games/760/seats');
    await expectStatus(res, 200);
    expect(res.json().guests).toEqual([
      { id: U.mentor, name: 'GuMentor', posts: 2 },
      { id: U.other, name: 'GuOther', posts: 0 },
    ]);
    expect(res.json().otherPosters.map((p: { id: number }) => p.id)).not.toContain(U.mentor);
    expect(res.json().seats.flatMap((s: { holders: { id: number }[] }) => s.holders.map((h) => h.id))).not.toContain(U.mentor);
  });

  it('a guest with no room yet reads no room of the game', async () => {
    await expectStatus(await call('mentor', 'GET', `/chat/rooms/${MOD_CHAT}`), 404, 'not_allowed');
    const list = await call('mentor', 'GET', '/chat/rooms');
    expect(list.json().map((r: { roomId: number }) => r.roomId)).toEqual([]);
  });

  it('the chat setup offers the guests, and the moderator puts the mentor in one room under an alias', async () => {
    const setup = await call('mod', 'GET', '/games/760/chat/setup');
    await expectStatus(setup, 200);
    const guests = setup.json().people.filter((p: { kind: string }) => p.kind === 'guest').map((p: { userId: number }) => p.userId);
    expect(guests).toEqual([U.mentor, U.other]);

    const add = await call('mod', 'POST', `/games/760/chat/setup/rooms/${MOD_CHAT}/places`, { user: U.mentor, alias: 'GuMentor (Mentor)', color: '#336699' });
    await expectStatus(add, 200);
    expect(await personPlaces(U.mentor)).toEqual([{ id: add.json().id, room_id: MOD_CHAT, alias: 'GuMentor (Mentor)' }]);

    const after = await call('mod', 'GET', '/games/760/chat/setup');
    const room = after.json().rooms.find((r: { id: number }) => r.id === MOD_CHAT);
    const mine = room.places.find((p: { userId: number; seatId: number | null }) => p.userId === U.mentor && p.seatId === null);
    expect(mine).toMatchObject({ guest: true, moderator: false, alias: 'GuMentor (Mentor)' });
  });

  it('someone who isn\'t a guest still can\'t be put in a room', async () => {
    await expectStatus(await call('mod', 'POST', `/games/760/chat/setup/rooms/${WOLVES}/places`, { user: U.out }), 400, 'bad_member');
  });

  it('the guest reads and posts in their room, and no other, while the game runs', async () => {
    const list = await call('mentor', 'GET', '/chat/rooms');
    expect(list.json().map((r: { roomId: number }) => r.roomId)).toEqual([MOD_CHAT]);
    await expectStatus(await call('mentor', 'GET', `/chat/rooms/${MOD_CHAT}/messages`), 200);
    await expectStatus(await call('mentor', 'POST', `/chat/rooms/${MOD_CHAT}/messages`, { text: 'Think about who voted first.', clientId: 'gu-1' }), 200);
    await expectStatus(await call('mentor', 'GET', `/chat/rooms/${WOLVES}`), 404, 'not_allowed');
    await expectStatus(await call('mentor', 'POST', `/chat/rooms/${WOLVES}/messages`, { text: 'hi', clientId: 'gu-2' }), 404);
    // The other guest, in no room, still reads nothing.
    await expectStatus(await call('other', 'GET', `/chat/rooms/${MOD_CHAT}`), 404, 'not_allowed');
  });

  it('the apps show a guest their rooms in the chat list, but no game card (Todd, 2026-12-29)', async () => {
    const mine = await call('mentor', 'GET', '/games/mine');
    await expectStatus(mine, 200);
    expect(mine.json().map((g: { id: number }) => g.id)).not.toContain(760);
  });

  it('a guest can\'t take a seat or become a moderator until they are off the guest list', async () => {
    await expectStatus(await call('mod', 'PUT', '/games/761/guests', { userIds: [U.other] }), 200);
    await expectStatus(await call('other', 'POST', '/games/761/signup'), 409, 'guest_cant_join');
    await expectStatus(await call('mod', 'POST', '/games/761/seats', { userId: U.other }), 409, 'guest_cant_join');
    await expectStatus(await call('mod', 'PUT', '/games/761/moderators', { userIds: [U.mod, U.other] }), 409, 'guest_cant_join');
    await expectStatus(await call('mod', 'PUT', '/games/761/guests', { userIds: [] }), 200);
    expect(await guestsOf(761)).toEqual([]);
  });

  it('taking the mentor off the list takes them out of every room; their message stays', async () => {
    await expectStatus(await call('mod', 'PUT', '/games/760/guests', { userIds: [U.other] }), 200);
    expect(await guestsOf(760)).toEqual([U.other]);
    expect(await personPlaces(U.mentor)).toEqual([]);
    await expectStatus(await call('mentor', 'GET', `/chat/rooms/${MOD_CHAT}`), 404, 'not_allowed');
    const kept = await rootQuery<{ n: number }>('SELECT COUNT(*) AS n FROM Chat_messages WHERE room_id = ? AND user_id = ?', [MOD_CHAT, U.mentor]);
    expect(Number(kept[0]!.n)).toBe(1);
  });
});
