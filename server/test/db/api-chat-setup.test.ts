// Chat room setup (step 5.5c) through the real HTTP app, real logins and the
// real procedures, on the test data only (fixtures.sql: users 1107-1117,
// games 620-628, rooms 711-716). Tests run in order and build on each other
// where they share a game; each says which rows it relies on.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = {
  mod: 1107, co: 1108, a: 1109, b: 1110, c: 1111, d: 1112, out: 1113, staff: 1114, admin: 1115, blocked: 1116, rep: 1117,
} as const;
type Who = keyof typeof U | 'nobody';
const NAMES: Record<number, string> = {
  1107: 'CsMod', 1108: 'CsCoMod', 1109: 'CsA', 1110: 'CsB', 1111: 'CsC', 1112: 'CsD', 1113: 'CsOut', 1114: 'CsStaff',
  1115: 'CsAdmin', 1116: 'CsBlocked', 1117: 'CsRep',
};
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };
const HIDDEN = '<!-- invis -->';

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
    headers: { ...(method === 'GET' ? {} : JS), ...(who === 'nobody' ? {} : { cookie: cookies.get(who)! }) },
    ...(payload ? { payload } : method === 'GET' || method === 'DELETE' ? {} : { payload: {} }),
  });
}

async function expectStatus(res: Awaited<ReturnType<typeof call>>, status: number, error?: string) {
  expect(res.statusCode, res.body).toBe(status);
  if (error) expect(res.json().error).toBe(error);
}

const S = (game: number) => `/games/${game}/chat/setup`;

type Place = { id: number; room_id: number; seat_id: number | null; user_id: number | null; color: string; alias: string | null; lock: string; max_post: number | null; remaining_post: number | null; open: Date | null; close: Date | null };
const places = async (room: number) =>
  rootQuery<Place>('SELECT id, room_id, seat_id, user_id, color, alias, `lock`, max_post, remaining_post, open, close FROM Chat_users WHERE room_id = ? ORDER BY id', [room]);
const place = async (id: number) => (await rootQuery<Place>('SELECT id, room_id, seat_id, user_id, color, alias, `lock`, max_post, remaining_post, open, close FROM Chat_users WHERE id = ?', [id]))[0];
const room = async (id: number) =>
  (await rootQuery<{ id: number; name: string; lock: string; max_post: number | null; remaining_post: number | null }>(
    'SELECT id, name, `lock`, max_post, remaining_post FROM Chat_rooms WHERE id = ?',
    [id],
  ))[0];
const roomsOf = async (game: number) => rootQuery<{ id: number; name: string }>('SELECT id, name FROM Chat_rooms WHERE game_id = ? ORDER BY id', [game]);
const lastEvent = async () => Number((await rootQuery<{ n: number | null }>('SELECT MAX(id) AS n FROM Live_events'))[0]!.n ?? 0);
/** The live events written since `after`: kind, room, user. */
const eventsSince = async (after: number) =>
  rootQuery<{ kind: string; room_id: number | null; user_id: number | null; game_id: number | null }>(
    'SELECT kind, room_id, user_id, game_id FROM Live_events WHERE id > ? ORDER BY user_id, id',
    [after],
  );
const roomNotes = async (after: number) =>
  (await eventsSince(after)).filter((e) => e.kind === 'room').map((e) => e.user_id).sort((x, y) => x! - y!);

describe.runIf(withFixtures)('the 5.5c chat room setup', () => {
  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 1107 AND 1117', [php.bcrypt_y.hash]);
    for (const who of Object.keys(U) as (keyof typeof U)[]) {
      if (who === 'blocked') continue;
      const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: NAMES[U[who]], password: PW, remember: false } });
      expect(res.statusCode, `login ${who}`).toBe(200);
      const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
      cookies.set(who, `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`);
    }
    // A blocked user's login: made while they could log in, then blocked.
    await rootQuery('UPDATE Users SET level = 3 WHERE id = 1116');
    const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: 'CsBlocked', password: PW, remember: false } });
    const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
    cookies.set('blocked', `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`);
    await rootQuery('UPDATE Users SET level = 0 WHERE id = 1116');
  });

  describe('who may', () => {
    // The setup read and a harmless change (room 712's lock set to what it is).
    const cases: [Who, number, string | undefined][] = [
      ['nobody', 401, undefined],
      ['blocked', 401, undefined],
      ['out', 403, 'not_editor'],
      ['a', 403, 'not_editor'],
      ['rep', 403, 'not_editor'],
      ['staff', 403, 'not_editor'],
      ['admin', 403, 'not_editor'],
      ['mod', 200, undefined],
      ['co', 200, undefined],
    ];
    it.each(cases)('%s on a running game: %i %s', async (who, status, error) => {
      const before = await lastEvent();
      await expectStatus(await call(who, 'GET', S(620)), status, error);
      await expectStatus(await call(who, 'PUT', `${S(620)}/rooms/712/lock`, { lock: 'Off' }), status, error);
      await expectStatus(await call(who, 'POST', '/games/620/chat/broadcast', { text: 'x', clientId: `who-${who}`, rooms: [712] }), status, error);
      if (status !== 200) expect(await eventsSince(before)).toEqual([]);
    });

    it.each([
      ['mod', 622, 409, 'chat_setup_closed'], // Finished
      ['admin', 622, 409, 'chat_setup_closed'], // an editor of a Finished game, but its rooms are closed to setup
      ['mod', 623, 409, 'game_canceled'],
      ['mod', 624, 409, 'chat_setup_closed'], // Scheduled
      ['mod', 625, 200, undefined], // a sub-thread of a running game
      ['co', 625, 200, undefined],
      ['mod', 626, 409, 'chat_setup_closed'], // a sub-thread of a Finished game
      ['mod', 999999, 404, 'game_not_found'],
    ] as [Who, number, number, string | undefined][])('%s on game %i: %i %s', async (who, game, status, error) => {
      await expectStatus(await call(who, 'GET', S(game)), status, error);
      await expectStatus(await call(who, 'POST', `${S(game)}/mod-chats`, {}), status, error);
    });

    it('a room or place of another game: 404, nothing changed', async () => {
      const before = await lastEvent();
      await expectStatus(await call('mod', 'PUT', `${S(620)}/rooms/715/lock`, { lock: 'On' }), 404, 'room_not_found');
      await expectStatus(await call('mod', 'POST', `${S(620)}/rooms/715/reset`), 404, 'room_not_found');
      await expectStatus(await call('mod', 'PUT', `${S(620)}/rooms/711/places/71501/lock`, { lock: 'On' }), 404, 'place_not_found');
      await expectStatus(await call('mod', 'PUT', `${S(620)}/rooms/711/places/71201`, { color: '#123456' }), 404, 'place_not_found');
      await expectStatus(await call('mod', 'POST', `${S(620)}/rooms/delete`, { rooms: [712, 715] }), 404, 'room_not_found');
      await expectStatus(await call('mod', 'POST', '/games/620/chat/broadcast', { text: 'x', clientId: 'other', rooms: [715] }), 404, 'room_not_found');
      expect((await room(715))!.lock).toBe('Off');
      expect((await place(71501))!.lock).toBe('Off');
      expect((await place(71201))!.color).toBe('#112233');
      expect(await room(712)).toBeDefined();
      expect(await eventsSince(before)).toEqual([]);
    });
  });

  describe('reading the setup', () => {
    it('every room with its places, the seats (holder now) and the moderators', async () => {
      const res = await call('mod', 'GET', S(620));
      await expectStatus(res, 200);
      const { rooms, people } = res.json();
      expect(rooms.map((r: { id: number }) => r.id).sort()).toEqual([711, 712, 713]);
      const wolves = rooms.find((r: { id: number }) => r.id === 711);
      expect(wolves).toMatchObject({ name: 'Wolves', lock: 'On', maxPosts: 10, remainingPosts: 0, messageCount: 3 });
      expect(wolves.places.map((p: { id: number; moderator: boolean; name: string }) => [p.id, p.moderator, p.name])).toEqual([
        [71104, true, 'CsCoMod'],
        [71103, true, 'CsMod'],
        [71101, false, 'CsA'],
        [71102, false, 'CsB'],
      ]);
      expect(wolves.places.find((p: { id: number }) => p.id === 71101)).toMatchObject({
        seatId: 62001, userId: U.a, alias: 'Fox', hidden: false, color: '#112233', lock: 'On', maxPosts: 5, remainingPosts: 0, close: null,
      });
      const secure = rooms.find((r: { id: number }) => r.id === 713);
      expect(secure.places.find((p: { id: number }) => p.id === 71302)).toMatchObject({ seatId: 62002, alias: null, hidden: true });
      expect(people).toEqual([
        { kind: 'seat', seatId: 62001, userId: U.a, name: 'CsA', alias: 'Fox', dead: false, modChatId: 712, profileColor: '#112233' },
        { kind: 'seat', seatId: 62002, userId: U.b, name: 'CsB', alias: null, dead: false, modChatId: null, profileColor: null },
        { kind: 'seat', seatId: 62003, userId: U.c, name: 'CsC', alias: null, dead: true, modChatId: null, profileColor: null },
        { kind: 'seat', seatId: 62004, userId: U.d, name: 'CsD', alias: null, dead: false, modChatId: null, profileColor: null },
        { kind: 'moderator', seatId: null, userId: U.co, name: 'CsCoMod', alias: null, dead: false, modChatId: null, profileColor: null },
        { kind: 'moderator', seatId: null, userId: U.mod, name: 'CsMod', alias: null, dead: false, modChatId: null, profileColor: '#aa0000' },
      ]);
    });
  });

  describe('rooms', () => {
    let made = 0;
    it('a new room has its members and every moderator; the people concerned are told, privately', async () => {
      const before = await lastEvent();
      const res = await call('co', 'POST', `${S(620)}/rooms`, {
        name: '  ',
        maxPosts: 20,
        members: [
          { seat: 62004, alias: ' Owl ', color: '#00FF00', maxPosts: 3 },
          { seat: 62003, hidden: true },
          { seat: 62001, profileColor: true },
          { user: U.co, color: '#0000ff' },
        ],
      });
      await expectStatus(res, 200);
      made = res.json().id;
      expect(await room(made)).toMatchObject({ name: 'Unnamed Chat Room', lock: 'Off', max_post: 20, remaining_post: 20 });
      const p = await places(made);
      expect(p.map((x) => [x.seat_id, x.user_id, x.alias, x.color, x.max_post, x.remaining_post])).toEqual([
        [62004, null, 'Owl', '#00FF00', 3, 3],
        [62003, null, HIDDEN, '#000000', null, null],
        [62001, null, null, '#112233', null, null],
        [null, U.co, null, '#0000ff', null, null],
        [null, U.mod, null, '#aa0000', null, null], // added because every moderator is in every room, in their profile colour
      ]);
      expect(p[0]!.open).not.toBeNull();
      expect(await roomNotes(before)).toEqual([U.mod, U.co, U.a, U.c, U.d].sort((x, y) => x - y));
      expect((await eventsSince(before)).every((e) => e.kind === 'room' && e.room_id === made && e.game_id === 620)).toBe(true);
    });

    it.each([
      [{ seat: 62201 }, 400, 'bad_member'], // another game's seat
      [{ user: U.out }, 400, 'bad_member'], // not a moderator of the game
      [{ seat: 62001 }, 409, 'already_member'],
      [{ user: U.mod, hidden: true }, 409, 'moderator_place'],
      [{ user: U.mod, maxPosts: 5 }, 409, 'moderator_place'],
    ] as [object, number, string][])('a room with member %j: %i %s, and no room is made', async (member, status, error) => {
      const before = (await roomsOf(620)).length;
      const event = await lastEvent();
      await expectStatus(await call('mod', 'POST', `${S(620)}/rooms`, { name: 'Bad', members: [{ seat: 62002 }, member, ...(error === 'already_member' ? [member] : [])] }), status, error);
      expect((await roomsOf(620)).length).toBe(before);
      expect(await eventsSince(event)).toEqual([]);
    });

    it('renaming and a new limit; the limit keeps what has been used', async () => {
      await rootQuery('UPDATE Chat_rooms SET remaining_post = 15 WHERE id = ?', [made]);
      await expectStatus(await call('mod', 'PUT', `${S(620)}/rooms/${made}`, { name: ' Night talk ', maxPosts: 30 }), 200);
      expect(await room(made)).toMatchObject({ name: 'Night talk', max_post: 30, remaining_post: 25 });
      await expectStatus(await call('mod', 'PUT', `${S(620)}/rooms/${made}`, { maxPosts: null }), 200);
      expect(await room(made)).toMatchObject({ name: 'Night talk', max_post: null, remaining_post: null });
    });

    it('locks are set, not toggled; a reset lifts On but never Secure', async () => {
      for (let i = 0; i < 2; i++) await expectStatus(await call('mod', 'PUT', `${S(620)}/rooms/713/lock`, { lock: 'Secure' }), 200);
      expect((await room(713))!.lock).toBe('Secure');
      await expectStatus(await call('mod', 'POST', `${S(620)}/rooms/711/reset`), 200);
      expect(await room(711)).toMatchObject({ lock: 'Off', max_post: 10, remaining_post: 10 });
      await rootQuery("UPDATE Chat_rooms SET `lock` = 'Secure', remaining_post = 0 WHERE id = 711");
      await expectStatus(await call('mod', 'POST', `${S(620)}/rooms/711/reset`), 200);
      expect(await room(711)).toMatchObject({ lock: 'Secure', remaining_post: 10 });
      const before = await lastEvent();
      await expectStatus(await call('mod', 'PUT', `${S(620)}/rooms/711/lock`, { lock: 'On' }), 200);
      expect((await room(711))!.lock).toBe('On');
      // A room-wide change: the moderators and everyone in the room.
      expect(await roomNotes(before)).toEqual([U.mod, U.co, U.a, U.b]);
    });
  });

  describe('places', () => {
    it('a seat or a moderator is added; a moderator twice is refused', async () => {
      const before = await lastEvent();
      const res = await call('mod', 'POST', `${S(620)}/rooms/712/places`, { seat: 62004, maxPosts: 2 });
      await expectStatus(res, 200);
      expect(await place(res.json().id)).toMatchObject({ seat_id: 62004, user_id: null, color: '#000000', max_post: 2, remaining_post: 2 });
      expect(await roomNotes(before)).toEqual([U.mod, U.co, U.d]); // the seat's holder now, never the replaced one
      await expectStatus(await call('mod', 'POST', `${S(620)}/rooms/712/places`, { user: U.co }), 409, 'already_member');
    });

    it('colour, alias and hidden', async () => {
      const url = `${S(620)}/rooms/711/places/71102`;
      await expectStatus(await call('mod', 'PUT', url, { color: '#ABCDEF', alias: '  Owl ' }), 200);
      expect(await place(71102)).toMatchObject({ color: '#ABCDEF', alias: 'Owl' });
      await expectStatus(await call('mod', 'PUT', url, { hidden: true }), 200);
      expect((await place(71102))!.alias).toBe(HIDDEN);
      await expectStatus(await call('mod', 'PUT', url, { hidden: false }), 200);
      expect((await place(71102))!.alias).toBeNull();
      await expectStatus(await call('mod', 'PUT', url, { hidden: true }), 200);
      await expectStatus(await call('mod', 'PUT', url, { alias: 'Shown again' }), 200); // an alias given while hidden shows them under it
      expect((await place(71102))!.alias).toBe('Shown again');
      await expectStatus(await call('mod', 'PUT', url, { alias: '' }), 200);
      expect((await place(71102))!.alias).toBeNull();
      await expectStatus(await call('mod', 'PUT', `${S(620)}/rooms/711/places/71101`, { profileColor: true, color: '#000000' }), 200);
      expect((await place(71101))!.color).toBe('#112233'); // the profile colour wins
      await expectStatus(await call('mod', 'PUT', url, { alias: HIDDEN }), 400, 'bad_chat_value');
    });

    it("a moderator's place: colour and alias may change; hidden, limits, locks, windows, resets and removal may not", async () => {
      const url = `${S(620)}/rooms/711/places/71103`;
      await expectStatus(await call('co', 'PUT', url, { color: '#010203', alias: 'The Moon' }), 200);
      expect(await place(71103)).toMatchObject({ color: '#010203', alias: 'The Moon' });
      const before = await lastEvent();
      await expectStatus(await call('co', 'PUT', url, { hidden: true }), 409, 'moderator_place');
      await expectStatus(await call('co', 'PUT', url, { maxPosts: 3 }), 409, 'moderator_place');
      await expectStatus(await call('co', 'PUT', `${url}/lock`, { lock: 'On' }), 409, 'moderator_place');
      await expectStatus(await call('co', 'PUT', `${url}/window`, { mode: 'close_now' }), 409, 'moderator_place');
      await expectStatus(await call('co', 'POST', `${url}/reset`), 409, 'moderator_place');
      await expectStatus(await call('co', 'DELETE', url), 409, 'moderator_place');
      expect(await place(71103)).toMatchObject({ lock: 'Off', close: null, alias: 'The Moon', max_post: null });
      expect(await eventsSince(before)).toEqual([]);
    });

    it('a member lock is set, not toggled; a reset gives the full limit back and lifts On, never Secure', async () => {
      const url = `${S(620)}/rooms/711/places/71101`;
      await expectStatus(await call('mod', 'POST', `${url}/reset`), 200);
      expect(await place(71101)).toMatchObject({ lock: 'Off', remaining_post: 5 });
      for (let i = 0; i < 2; i++) await expectStatus(await call('mod', 'PUT', `${url}/lock`, { lock: 'Secure' }), 200);
      await rootQuery('UPDATE Chat_users SET remaining_post = 0 WHERE id = 71101');
      await expectStatus(await call('mod', 'POST', `${url}/reset`), 200);
      expect(await place(71101)).toMatchObject({ lock: 'Secure', remaining_post: 5 });
      await expectStatus(await call('mod', 'PUT', `${url}/lock`, { lock: 'Off' }), 200);
      expect((await place(71101))!.lock).toBe('Off');
    });

    it('read windows: by hand, open now, close now; a close before the open is refused', async () => {
      const url = `${S(620)}/rooms/711/places/71102/window`;
      await expectStatus(await call('mod', 'PUT', url, { mode: 'set', open: '2026-12-10T00:00:00Z', close: '2026-12-12T00:00:00Z' }), 200);
      // Stored on the database's clock (America/Chicago).
      const [w] = await rootQuery<{ o: string; c: string }>("SELECT DATE_FORMAT(open, '%Y-%m-%d %H:%i') AS o, DATE_FORMAT(close, '%Y-%m-%d %H:%i') AS c FROM Chat_users WHERE id = 71102");
      expect(w).toEqual({ o: '2026-12-09 18:00', c: '2026-12-11 18:00' });
      await expectStatus(await call('mod', 'PUT', url, { mode: 'set', open: '2026-12-12T00:00:00Z', close: '2026-12-10T00:00:00Z' }), 400, 'bad_window');
      await expectStatus(await call('mod', 'PUT', url, { mode: 'close_now' }), 200);
      const [closed] = await rootQuery<{ shut: number; kept: number }>(
        "SELECT close >= NOW() - INTERVAL 1 MINUTE AS shut, open = '2026-12-09 18:00:00' AS kept FROM Chat_users WHERE id = 71102",
      );
      expect(closed).toEqual({ shut: 1, kept: 1 }); // closed now; the open time kept
      await expectStatus(await call('mod', 'PUT', url, { mode: 'open_now' }), 200);
      const [now] = await rootQuery<{ fresh: number; c: unknown }>('SELECT open >= NOW() - INTERVAL 1 MINUTE AS fresh, close AS c FROM Chat_users WHERE id = 71102');
      expect(now).toEqual({ fresh: 1, c: null });
      await expectStatus(await call('mod', 'PUT', url, { mode: 'set', open: '2026-12-01T00:00:00Z', close: null }), 200);
    });

    it('a member is removed; their lines stay', async () => {
      const before = await lastEvent();
      await expectStatus(await call('mod', 'DELETE', `${S(620)}/rooms/711/places/71102`), 200);
      expect(await place(71102)).toBeUndefined();
      expect(await rootQuery('SELECT id FROM Chat_messages WHERE id = 71102')).toHaveLength(1);
      expect(await roomNotes(before)).toEqual([U.mod, U.co, U.b]); // told before they went
      await expectStatus(await call('mod', 'DELETE', `${S(620)}/rooms/711/places/71102`), 404, 'place_not_found');
      await expectStatus(await call('mod', 'POST', `${S(620)}/rooms/711/places`, { seat: 62002 }), 200); // and back again
    });
  });

  describe('mod chats and pair chats', () => {
    it('a mod chat for each seat, with every moderator; again: only the missing ones', async () => {
      const before = await lastEvent();
      const res = await call('mod', 'POST', `${S(621)}/mod-chats`, { roomMaxPosts: 50, playerMaxPosts: 10, playerColor: '#336699' });
      await expectStatus(res, 200);
      expect(res.json()).toEqual({ created: 2 });
      const made = await roomsOf(621);
      expect(made.map((r) => r.name)).toEqual(['Mod chat - CsA', 'Mod chat - CsB']);
      const links = await rootQuery<{ id: number; modchat_id: number }>('SELECT id, modchat_id FROM Seats WHERE game_id = 621 ORDER BY id');
      expect(links).toEqual([{ id: 62101, modchat_id: made[0]!.id }, { id: 62102, modchat_id: made[1]!.id }]);
      expect((await places(made[0]!.id)).map((p) => [p.seat_id, p.user_id, p.color, p.max_post])).toEqual([
        [62101, null, '#336699', 10],
        [null, U.mod, '#aa0000', null],
      ]);
      expect(await room(made[0]!.id)).toMatchObject({ max_post: 50, remaining_post: 50 });
      expect(await roomNotes(before)).toEqual([U.mod, U.mod, U.a, U.b]);

      await expectStatus(await call('mod', 'POST', `${S(621)}/mod-chats`, {}), 200, undefined);
      expect((await roomsOf(621)).length).toBe(2);
      await rootQuery('INSERT INTO Seats (id, game_id, role_id, alias_color) VALUES (62103, 621, 1, ?)', ['#000000']);
      await rootQuery('INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (62103, 621, 1111, 1)');
      const again = await call('mod', 'POST', `${S(621)}/mod-chats`, { profileColor: true });
      expect(again.json()).toEqual({ created: 1 });
      const added = (await roomsOf(621)).at(-1)!;
      expect(added.name).toBe('Mod chat - CsC');
      expect((await places(added.id))[0]).toMatchObject({ seat_id: 62103, color: '#000000', max_post: null }); // CsC has no profile colour
    });

    it('a pair chat for every two seats; a pair that has a room is skipped', async () => {
      const res = await call('mod', 'POST', `${S(628)}/pair-chats`, { playerMaxPosts: 4, profileColor: true });
      await expectStatus(res, 200);
      expect(res.json()).toEqual({ created: 2 });
      const made = (await roomsOf(628)).filter((r) => r.id !== 716);
      expect(made.map((r) => r.name)).toEqual(['Player chat - CsA, CsC', 'Player chat - CsB, CsC']);
      expect((await places(made[0]!.id)).map((p) => [p.seat_id, p.user_id, p.color, p.max_post])).toEqual([
        [62801, null, '#112233', 4], // CsA's profile colour
        [62803, null, '#000000', 4], // every player gets the settings, not only the first two
        [null, U.mod, '#aa0000', null],
      ]);
      expect((await call('mod', 'POST', `${S(628)}/pair-chats`, {})).json()).toEqual({ created: 0 });
      // Mod chats aren't pairs: a room with one seat doesn't count.
      expect((await call('mod', 'POST', `${S(628)}/mod-chats`, {})).json()).toEqual({ created: 3 });
      expect((await call('mod', 'POST', `${S(628)}/pair-chats`, {})).json()).toEqual({ created: 0 });
    });
  });

  describe('broadcast', () => {
    it('one message in every room, locked ones too, using no posts; a resend posts nothing twice', async () => {
      await rootQuery("UPDATE Chat_users SET remaining_post = 0, `lock` = 'On' WHERE id = 71101");
      const counts = async () => rootQuery<{ id: number; rp: number | null }>('SELECT id, remaining_post AS rp FROM Chat_rooms WHERE game_id = 620 ORDER BY id');
      const limits = await counts();
      const before = await lastEvent();
      const res = await call('co', 'POST', '/games/620/chat/broadcast', { text: '**Dawn** breaks <script>x</script>', clientId: 'dawn-2', rooms: 'all' });
      await expectStatus(res, 200);
      const n = (await roomsOf(620)).length;
      expect(res.json()).toEqual({ rooms: n });
      const lines = await rootQuery<{ room_id: number; user_id: number; seat_id: number | null; kind: string; message: string }>(
        "SELECT room_id, user_id, seat_id, kind, message FROM Chat_messages WHERE client_id LIKE 'dawn-2/%' ORDER BY room_id",
      );
      expect(lines.length).toBe(n);
      expect(lines.map((l) => l.room_id)).toContain(713); // the Secure room
      for (const l of lines) {
        expect(l).toMatchObject({ user_id: U.co, seat_id: null, kind: 'broadcast' });
        expect(l.message).toContain('<b>Dawn</b>');
        expect(l.message).not.toContain('<script');
      }
      expect(await counts()).toEqual(limits);
      expect((await place(71101))!.remaining_post).toBe(0);
      const ev = await eventsSince(before);
      expect(ev.filter((e) => e.kind === 'message').length).toBe(n);
      const [read] = await rootQuery<{ n: number }>('SELECT COUNT(*) AS n FROM Chat_reads WHERE user_id = ? AND room_id IN (SELECT id FROM Chat_rooms WHERE game_id = 620)', [U.co]);
      expect(Number(read!.n)).toBe(n);

      const again = await call('co', 'POST', '/games/620/chat/broadcast', { text: '**Dawn** breaks', clientId: 'dawn-2', rooms: 'all' });
      expect(again.json()).toEqual({ rooms: n });
      expect(await rootQuery("SELECT id FROM Chat_messages WHERE client_id LIKE 'dawn-2/%'")).toHaveLength(n);
    });

    it('chosen rooms only; an empty message is refused', async () => {
      const res = await call('mod', 'POST', '/games/620/chat/broadcast', { text: 'just two', clientId: 'two', rooms: [711, 712] });
      expect(res.json()).toEqual({ rooms: 2 });
      expect((await rootQuery<{ room_id: number }>("SELECT room_id FROM Chat_messages WHERE client_id LIKE 'two/%' ORDER BY room_id")).map((r) => r.room_id)).toEqual([711, 712]);
      await expectStatus(await call('mod', 'POST', '/games/620/chat/broadcast', { text: '  ', clientId: 'blank', rooms: 'all' }), 400, 'empty_message');
    });
  });

  describe('deleting rooms', () => {
    it('a room goes with everything in it; the links to it are cleared; its people are told without the room', async () => {
      await rootQuery('UPDATE Seats SET modchat_id = 711 WHERE id = 62002');
      const before = await lastEvent();
      const res = await call('mod', 'POST', `${S(620)}/rooms/delete`, { rooms: [711, 712] });
      await expectStatus(res, 200);
      expect(res.json()).toEqual({ deleted: 2 });
      for (const [table, column] of [
        ['Chat_rooms', 'id'], ['Chat_users', 'room_id'], ['Chat_messages', 'room_id'], ['Chat_reads', 'room_id'], ['Chat_thread_reads', 'room_id'],
      ] as const) {
        expect(await rootQuery(`SELECT 1 FROM ${table} WHERE ${column} IN (711, 712)`), table).toHaveLength(0);
      }
      for (const table of ['Chat_message_edits', 'Chat_reactions', 'Chat_mentions']) {
        expect(await rootQuery(`SELECT 1 FROM ${table} WHERE message_id BETWEEN 71101 AND 71103`), table).toHaveLength(0);
      }
      expect(await rootQuery('SELECT id FROM Seats WHERE modchat_id IN (711, 712)')).toHaveLength(0);
      expect((await rootQuery<{ room_id: unknown }>('SELECT room_id FROM Locations WHERE id = 720'))[0]!.room_id).toBeNull();
      const notes = (await eventsSince(before)).filter((e) => e.kind === 'room');
      expect(notes.length).toBeGreaterThan(0);
      expect(notes.every((e) => e.room_id === null && e.game_id === 620)).toBe(true);
      expect([...new Set(notes.map((e) => e.user_id))].sort()).toEqual([U.mod, U.co, U.a, U.b, U.d].sort((x, y) => x - y));
    });

    it('a list with an id twice or a room that is gone: refused, nothing deleted', async () => {
      const left = (await roomsOf(620)).length;
      await expectStatus(await call('mod', 'POST', `${S(620)}/rooms/delete`, { rooms: [713, 713] }), 400, 'bad_chat_value');
      await expectStatus(await call('mod', 'POST', `${S(620)}/rooms/delete`, { rooms: [713, 711] }), 404, 'room_not_found');
      expect((await roomsOf(620)).length).toBe(left);
    });
  });

  it('no setup change ever writes a public game note', async () => {
    expect(await rootQuery("SELECT id FROM Live_events WHERE kind = 'game' AND game_id IN (620, 621, 625, 628)")).toHaveLength(0);
  });
});
