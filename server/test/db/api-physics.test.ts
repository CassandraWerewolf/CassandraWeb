// Physics setup (step 5.7) through the real HTTP app, real logins and the
// real procedures, on the test data (fixtures.sql: users 1130-1138, games
// 730-736). The world is built through the API itself, step by step, so the
// tests run in order.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PhysicsDocument, PhysicsSetup } from 'cassy-shared/api';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = { mod: 1130, comod: 1131, a: 1132, b: 1133, rep: 1134, out: 1135, staff: 1136, admin: 1137 } as const;
const NAMES: Record<number, string> = {
  [U.mod]: 'PhMod',
  [U.comod]: 'PhCoMod',
  [U.a]: 'PhA',
  [U.b]: 'PhB',
  [U.rep]: 'PhRep',
  [U.out]: 'PhOut',
  [U.staff]: 'PhStaff',
  [U.admin]: 'PhAdmin',
};
const SEAT_A = 73001;
const SEAT_B = 73002;
const MODCHAT_A = 7360;
const MODCHAT_B = 7361;
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };

const app = buildApp({ logLevel: 'silent', trustProxy: false }, {
  live: null,
  refreshAvatar: async () => ({ result: 'unchanged', file: null }),
});
const cookies: Record<number, string> = {};

async function login(id: number): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: NAMES[id], password: PW, remember: false } });
  expect(res.statusCode, `${NAMES[id]}: ${res.body}`).toBe(200);
  const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
  return `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`;
}

type Method = 'GET' | 'PUT' | 'POST' | 'DELETE';
function call(who: number, method: Method, url: string, payload?: unknown) {
  return app.inject({
    method,
    url: `/api${url}`,
    headers: { ...(method === 'GET' ? {} : JS), cookie: cookies[who] },
    ...(payload === undefined ? {} : { payload: payload as object }),
  });
}

async function ok<T = { id: number }>(who: number, method: Method, url: string, payload?: unknown): Promise<T> {
  const res = await call(who, method, url, payload);
  expect(res.statusCode, `${method} ${url}: ${res.body}`).toBe(200);
  return res.json() as T;
}

async function refused(who: number, method: Method, url: string, payload: unknown, status: number, error: string) {
  const res = await call(who, method, url, payload);
  expect(res.statusCode, `${method} ${url}: ${res.body}`).toBe(status);
  expect(res.json().error).toBe(error);
}

const setup = (game = 730) => ok<PhysicsSetup>(U.mod, 'GET', `/games/${game}/physics`);

/** Cassandra's notices in a room, oldest first. */
const notices = async (room: number) =>
  (await rootQuery<{ message: string }>("SELECT message FROM Chat_messages WHERE room_id = ? AND kind = 'notice' AND user_id = 306 ORDER BY id", [room])).map(
    (r) => r.message,
  );

/** A seat's place in a room: open (no close time), lock, alias. */
async function place(room: number, seat: number) {
  const rows = await rootQuery<{ close: Date | null; lock: string; alias: string | null }>(
    'SELECT `close`, `lock`, alias FROM Chat_users WHERE room_id = ? AND seat_id = ?',
    [room, seat],
  );
  return rows[0] ? { open: rows[0].close === null, lock: rows[0].lock, alias: rows[0].alias } : null;
}

describe.runIf(withFixtures)('physics setup (5.7)', () => {
  type Made = 'hall' | 'cellar' | 'garden' | 'door' | 'roomHall' | 'roomGarden' | 'roomNewHall' | 'roomRing' | 'roomRing2'
    | 'stairs' | 'ringTpl' | 'ring' | 'ring2' | 'lamp';
  /** What the tests made, by name (ids). */
  const W = {} as Record<Made, number>;

  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 1130 AND 1138', [php.bcrypt_y.hash]);
    for (const id of Object.values(U)) cookies[id] = await login(id);
  });

  afterAll(async () => {
    await rootQuery('DELETE FROM Remember_tokens WHERE user_id BETWEEN 1130 AND 1138');
    await app.close();
  });

  describe('who may', () => {
    it('reads: the game\'s editors only (moderators; staff and admins once Finished)', async () => {
      await ok(U.mod, 'GET', '/games/730/physics');
      await ok(U.comod, 'GET', '/games/730/physics');
      for (const who of [U.a, U.out, U.staff, U.admin]) await refused(who, 'GET', '/games/730/physics', undefined, 403, 'not_editor');
      await ok(U.staff, 'GET', '/games/732/physics');
      await ok(U.admin, 'GET', '/games/732/physics');
      await refused(U.mod, 'GET', '/games/999999/physics', undefined, 404, 'game_not_found');
      expect((await setup(730)).settings.open).toBe(true);
      expect((await ok<PhysicsSetup>(U.admin, 'GET', '/games/732/physics')).settings.open).toBe(false);
    });

    it('changes: moderators, while the game is in Sign-up or In Progress', async () => {
      const body = { moveLimit: null, itemLimit: null, resetMoves: 'none' };
      await ok(U.mod, 'PUT', '/games/731/physics/settings', body);
      await ok(U.comod, 'PUT', '/games/730/physics/settings', body);
      for (const who of [U.a, U.out, U.staff, U.admin]) {
        const res = await call(who, 'PUT', '/games/730/physics/settings', body);
        expect(res.statusCode, NAMES[who]).toBe(403);
      }
      await refused(U.mod, 'PUT', '/games/732/physics/settings', body, 409, 'physics_setup_closed');
      await refused(U.admin, 'PUT', '/games/732/physics/settings', body, 409, 'physics_setup_closed');
      await refused(U.mod, 'PUT', '/games/733/physics/settings', body, 409, 'physics_setup_closed');
      expect((await call(U.mod, 'PUT', '/games/736/physics/settings', body)).statusCode).toBe(409);
      await refused(U.mod, 'POST', '/games/732/physics/locations', { name: 'Late' }, 409, 'physics_setup_closed');
    });
  });

  describe('settings and schedule', () => {
    it('stores the limits and the reset', async () => {
      await ok(U.mod, 'PUT', '/games/730/physics/settings', { moveLimit: 2, itemLimit: 3, resetMoves: 'dawn' });
      expect((await setup()).settings).toMatchObject({ moveLimit: 2, itemLimit: 3, resetMoves: 'dawn' });
    });

    it('sets, changes and switches off each kind, starting the count now', async () => {
      await ok(U.mod, 'PUT', '/games/730/physics/schedule', {
        items: { frequency: '7daily', minute: 30, hour: 18 },
        movement: { frequency: 'hourly', minute: 5 },
      });
      let s = (await setup()).schedule;
      expect(s.map((r) => [r.type, r.frequency, r.minute, r.hour])).toEqual([
        ['item', '7daily', 30, 18],
        ['movement', 'hourly', 5, null],
      ]);
      expect(Math.abs(Date.parse(s[0]!.lastRun!) - Date.now())).toBeLessThan(120_000);
      await ok(U.mod, 'PUT', '/games/730/physics/schedule', { items: null, movement: { frequency: '15mins', minute: 0 } });
      s = (await setup()).schedule;
      expect(s.map((r) => [r.type, r.frequency])).toEqual([['movement', '15mins']]);
    });
  });

  describe('building the world', () => {
    it('adds locations; "new" makes a room with every moderator in it', async () => {
      W.hall = (await ok(U.mod, 'POST', '/games/730/physics/locations', { name: 'Hall', description: '<b>Big</b><script>x</script>', room: 'new' })).id;
      const hall = (await setup()).locations.find((l) => l.id === W.hall)!;
      expect(hall.description).toBe('<b>Big</b>');
      W.roomHall = hall.roomId!;
      const members = await rootQuery<{ user_id: number }>('SELECT user_id FROM Chat_users WHERE room_id = ? ORDER BY user_id', [W.roomHall]);
      expect(members.map((m) => m.user_id)).toEqual([U.mod, U.comod]);
      expect((await rootQuery<{ name: string }>('SELECT name FROM Chat_rooms WHERE id = ?', [W.roomHall]))[0]!.name).toBe('Hall');

      W.cellar = (await ok(U.mod, 'POST', '/games/730/physics/locations', { name: 'Cellar', room: W.roomHall })).id;
      W.garden = (await ok(U.mod, 'POST', '/games/730/physics/locations', { name: '  ', room: 'new' })).id;
      const garden = (await setup()).locations.find((l) => l.id === W.garden)!;
      expect(garden).toMatchObject({ name: 'Unnamed Location', visibility: 'Full', lock: 'Off' });
      W.roomGarden = garden.roomId!;
      await ok(U.mod, 'PUT', `/games/730/physics/locations/${W.garden}`, { name: 'Garden', visibility: 'Search' });
      expect((await setup()).locations.find((l) => l.id === W.garden)).toMatchObject({ name: 'Garden', visibility: 'Search', roomId: W.roomGarden });
    });

    it('refuses another game\'s rooms, records and sub-threads', async () => {
      await refused(U.mod, 'POST', '/games/730/physics/locations', { room: 99999 }, 404, 'room_not_found');
      await refused(U.mod, 'PUT', '/games/730/physics/locations/7350', { name: 'Theirs' }, 404, 'location_not_found');
      await refused(U.mod, 'POST', '/games/730/physics/locations', { subgame: 735 }, 400, 'bad_subgame');
      await refused(U.mod, 'POST', '/games/731/physics/locations', { room: W.roomHall }, 404, 'room_not_found');
    });

    it('adds exits with their links, refusing places of another game', async () => {
      W.stairs = (await ok(U.mod, 'POST', '/games/730/physics/exits', {
        name: 'Stairs',
        travelText: 'You climb.',
        links: [{ from: W.hall, to: W.cellar }, { from: W.cellar, to: W.hall }],
      })).id;
      const stairs = (await setup()).exits.find((e) => e.id === W.stairs)!;
      expect(stairs.links).toEqual([{ from: W.hall, to: W.cellar }, { from: W.cellar, to: W.hall }]);
      await refused(U.mod, 'POST', '/games/730/physics/exits', { links: [{ from: W.hall, to: 7350 }] }, 404, 'location_not_found');
      await ok(U.mod, 'PUT', `/games/730/physics/exits/${W.stairs}`, { links: [{ from: W.hall, to: W.cellar }] });
      expect((await setup()).exits.find((e) => e.id === W.stairs)!.links).toEqual([{ from: W.hall, to: W.cellar }]);
      expect((await setup()).exits.find((e) => e.id === W.stairs)!.name).toBe('Stairs');
    });

    it('"all exits" leads everywhere from everywhere else, never to itself, and again adds only what is missing', async () => {
      expect(await ok(U.mod, 'POST', '/games/730/physics/exits/all', {})).toEqual({ created: 3 });
      const exits = (await setup()).exits.filter((e) => ['Hall', 'Cellar', 'Garden'].includes(e.name));
      expect(exits).toHaveLength(3);
      for (const e of exits) {
        expect(e.links).toHaveLength(2);
        for (const l of e.links) expect(l.from).not.toBe(l.to);
      }
      expect(await ok(U.mod, 'POST', '/games/730/physics/exits/all', {})).toEqual({ created: 0 });
    });
  });

  describe('placing seats', () => {
    it('entering a place opens its room, with the notice, and tells the mod chat where the seat is', async () => {
      await ok(U.mod, 'PUT', `/games/730/physics/seats/${SEAT_A}`, { location: W.hall });
      expect(await place(W.roomHall, SEAT_A)).toEqual({ open: true, lock: 'Off', alias: null });
      expect(await notices(W.roomHall)).toEqual(['PhA has entered Hall']);
      expect(await notices(MODCHAT_A)).toEqual(['Current Location: <b>Hall</b><br /><b>Big</b>']);
    });

    it('moving within one room changes nothing in it', async () => {
      await ok(U.mod, 'PUT', `/games/730/physics/seats/${SEAT_A}`, { location: W.cellar });
      expect(await notices(W.roomHall)).toEqual(['PhA has entered Hall']);
      expect(await place(W.roomHall, SEAT_A)).toMatchObject({ open: true });
      expect((await notices(MODCHAT_A)).at(-1)).toBe('Current Location: <b>Cellar</b>');
    });

    it('leaving closes the place and locks it; coming back opens and unlocks it', async () => {
      await ok(U.mod, 'PUT', `/games/730/physics/seats/${SEAT_A}`, { location: W.garden });
      expect(await place(W.roomHall, SEAT_A)).toEqual({ open: false, lock: 'On', alias: null });
      expect((await notices(W.roomHall)).at(-1)).toBe('PhA has left Cellar');
      expect(await notices(W.roomGarden)).toEqual(['PhA has entered Garden']);
      await ok(U.mod, 'PUT', `/games/730/physics/seats/${SEAT_A}`, { location: W.hall });
      expect(await place(W.roomHall, SEAT_A)).toEqual({ open: true, lock: 'Off', alias: null });
      expect((await notices(W.roomHall)).at(-1)).toBe('PhA has entered Hall');
      expect(await place(W.roomGarden, SEAT_A)).toMatchObject({ open: false });
    });

    it('a Secure lock stays Secure, and the seat is not let back in by a move', async () => {
      await rootQuery("UPDATE Chat_users SET `lock` = 'Secure' WHERE room_id = ? AND seat_id = ?", [W.roomGarden, SEAT_A]);
      await ok(U.mod, 'PUT', `/games/730/physics/seats/${SEAT_A}`, { location: W.garden });
      expect(await place(W.roomGarden, SEAT_A)).toEqual({ open: true, lock: 'Secure', alias: null });
      await ok(U.mod, 'PUT', `/games/730/physics/seats/${SEAT_A}`, { location: W.hall });
      expect(await place(W.roomGarden, SEAT_A)).toEqual({ open: false, lock: 'Secure', alias: null });
    });

    it('limits, moves and the mod chat are stored; another game\'s place is refused', async () => {
      await ok(U.mod, 'PUT', `/games/730/physics/seats/${SEAT_B}`, { moves: 1, moveLimit: 4, itemLimit: null, modChat: MODCHAT_B });
      expect((await setup()).seats.find((s) => s.id === SEAT_B)).toMatchObject({ moves: 1, moveLimit: 4, itemLimit: null, modChatId: MODCHAT_B, locId: null });
      await refused(U.mod, 'PUT', `/games/730/physics/seats/${SEAT_B}`, { location: 7350 }, 404, 'location_not_found');
      await refused(U.mod, 'PUT', '/games/730/physics/seats/73101', { moves: 0 }, 404, 'seat_not_found');
    });

    it('a location\'s new room takes the seats standing there with it', async () => {
      const before = await notices(W.roomHall);
      W.roomNewHall = (await rootQuery<{ id: number }>("INSERT INTO Chat_rooms (game_id, name, created) VALUES (730, 'New hall', NOW()) RETURNING id"))[0]!.id;
      await ok(U.mod, 'PUT', `/games/730/physics/locations/${W.hall}`, { room: W.roomNewHall });
      // PhA stands in the hall: out of its old room (still the cellar's), into the new one.
      expect(await place(W.roomHall, SEAT_A)).toMatchObject({ open: false, lock: 'On' });
      expect((await notices(W.roomHall)).slice(before.length)).toEqual(['PhA has left Hall']);
      expect(await place(W.roomNewHall, SEAT_A)).toEqual({ open: true, lock: 'Off', alias: null });
      expect(await notices(W.roomNewHall)).toEqual(['PhA has entered Hall']);
      await ok(U.mod, 'PUT', `/games/730/physics/locations/${W.hall}`, { room: W.roomHall });
      expect(await place(W.roomHall, SEAT_A)).toEqual({ open: true, lock: 'Off', alias: null });
      expect(await place(W.roomNewHall, SEAT_A)).toMatchObject({ open: false });
    });
  });

  describe('items', () => {
    it('a template, then an item from it given to a seat: the item\'s room opens under its alias, and the description goes to the mod chat', async () => {
      W.roomRing = (await rootQuery<{ id: number }>("INSERT INTO Chat_rooms (game_id, name, created) VALUES (730, 'Ring room', NOW()) RETURNING id"))[0]!.id;
      W.ringTpl = (await ok(U.mod, 'POST', '/games/730/physics/templates', {
        name: 'Ring',
        description: 'It glows.',
        visibility: 'hide',
        mobility: 'mobile',
        room: W.roomRing,
        roomAlias: 'Ringbearer',
        roomColor: '#aa0000',
      })).id;
      W.ring = (await ok(U.mod, 'POST', '/games/730/physics/items', { template: W.ringTpl, owner: { seat: SEAT_B } })).id;
      const ring = (await setup()).items.find((i) => i.id === W.ring)!;
      expect(ring).toMatchObject({ name: 'Ring', description: 'It glows.', visibility: 'hide', roomAlias: 'Ringbearer', seatId: SEAT_B, userId: null, locId: null });
      expect(await place(W.roomRing, SEAT_B)).toEqual({ open: true, lock: 'Off', alias: 'Ringbearer' });
      expect((await rootQuery<{ color: string }>('SELECT color FROM Chat_users WHERE room_id = ? AND seat_id = ?', [W.roomRing, SEAT_B]))[0]!.color).toBe('#aa0000');
      expect(await notices(W.roomRing)).toEqual(['Ringbearer has acquired Ring']);
      expect(await notices(MODCHAT_B)).toEqual(['<b>Ring</b>: It glows.']);
    });

    it('an item without a template makes its own, as the old page did', async () => {
      W.lamp = (await ok(U.mod, 'POST', '/games/730/physics/items', { name: 'Lamp', owner: { location: W.cellar } })).id;
      const s = await setup();
      const lamp = s.items.find((i) => i.id === W.lamp)!;
      expect(lamp.locId).toBe(W.cellar);
      expect(s.templates.find((t) => t.id === lamp.templateId)!.name).toBe('Lamp');
    });

    it('owners: a seat or location of the game, one of its moderators, or nobody', async () => {
      await ok(U.mod, 'PUT', `/games/730/physics/items/${W.lamp}`, { owner: { user: U.comod } });
      expect((await setup()).items.find((i) => i.id === W.lamp)).toMatchObject({ userId: U.comod, locId: null, seatId: null });
      await ok(U.mod, 'PUT', `/games/730/physics/items/${W.lamp}`, { owner: null });
      expect((await setup()).items.find((i) => i.id === W.lamp)).toMatchObject({ userId: null, locId: null, seatId: null });
      await refused(U.mod, 'PUT', `/games/730/physics/items/${W.lamp}`, { owner: { user: U.out } }, 400, 'bad_owner');
      await refused(U.mod, 'PUT', `/games/730/physics/items/${W.lamp}`, { owner: { seat: 73101 } }, 400, 'bad_owner');
      await refused(U.mod, 'PUT', `/games/730/physics/items/${W.lamp}`, { owner: { location: 7350 } }, 400, 'bad_owner');
      await refused(U.mod, 'PUT', '/games/730/physics/items/7354', { name: 'Theirs' }, 404, 'item_not_found');
    });

    it('giving the item away closes its room, unless the seat still has another way in', async () => {
      W.ring2 = (await ok(U.mod, 'POST', '/games/730/physics/items', { template: W.ringTpl, name: 'Second ring', owner: { seat: SEAT_B } })).id;
      await ok(U.mod, 'PUT', `/games/730/physics/items/${W.ring}`, { owner: { location: W.garden } });
      expect(await place(W.roomRing, SEAT_B)).toMatchObject({ open: true });
      await ok(U.mod, 'PUT', `/games/730/physics/items/${W.ring2}`, { owner: { seat: SEAT_A } });
      expect(await place(W.roomRing, SEAT_B)).toEqual({ open: false, lock: 'On', alias: 'Ringbearer' });
      expect((await notices(W.roomRing)).at(-1)).toBe('Ringbearer has acquired Second ring');
      expect(await notices(W.roomRing)).toContain('Ringbearer no longer has Second ring');
      expect(await place(W.roomRing, SEAT_A)).toMatchObject({ open: true, alias: 'Ringbearer' });
    });

    it('changing a template for its items moves the holders to the new room', async () => {
      W.roomRing2 = (await rootQuery<{ id: number }>("INSERT INTO Chat_rooms (game_id, name, created) VALUES (730, 'Ring room 2', NOW()) RETURNING id"))[0]!.id;
      await ok(U.mod, 'PUT', `/games/730/physics/templates/${W.ringTpl}`, { room: W.roomRing2, applyToItems: true });
      expect(await place(W.roomRing, SEAT_A)).toMatchObject({ open: false });
      expect(await place(W.roomRing2, SEAT_A)).toMatchObject({ open: true, alias: 'Ringbearer' });
      const items = (await setup()).items.filter((i) => i.templateId === W.ringTpl);
      expect(items.map((i) => i.name).sort()).toEqual(['Ring', 'Ring']);
      expect(items.every((i) => i.roomId === W.roomRing2)).toBe(true);
    });

    it('bad values are refused before anything changes', async () => {
      await refused(U.mod, 'POST', '/games/730/physics/items', { room: 7360 + 99999 }, 404, 'room_not_found');
      await refused(U.mod, 'POST', '/games/730/physics/items', { template: 7352 }, 404, 'template_not_found');
      await refused(U.mod, 'PUT', `/games/730/physics/templates/7352`, { name: 'Theirs' }, 404, 'template_not_found');
    });
  });

  describe('a replacement', () => {
    it('takes over the seat\'s place in the world and its items; notices use the new holder\'s name', async () => {
      await ok(U.mod, 'POST', `/games/730/seats/${SEAT_A}/holders`, { userId: U.rep, period: 'Day', number: 1 });
      const seat = (await setup()).seats.find((s) => s.id === SEAT_A)!;
      expect(seat).toMatchObject({ name: 'PhRep', locId: W.hall });
      expect((await setup()).items.filter((i) => i.seatId === SEAT_A).map((i) => i.id)).toEqual([W.ring2]);
      await ok(U.mod, 'PUT', `/games/730/physics/seats/${SEAT_A}`, { location: W.garden });
      expect((await notices(W.roomHall)).at(-1)).toBe('PhRep has left Hall');
    });
  });

  describe('sub-threads', () => {
    it('standing in a place tied to a sub-thread gives a seat there; leaving takes it away', async () => {
      W.door = (await ok(U.mod, 'POST', '/games/730/physics/locations', { name: 'Secret door', subgame: 734 })).id;
      await ok(U.mod, 'PUT', `/games/730/physics/seats/${SEAT_B}`, { location: W.door });
      const subSeats = async () =>
        rootQuery<{ seat_id: number; user_id: number }>('SELECT seat_id, user_id FROM Players WHERE game_id = 734 ORDER BY seat_id');
      const held = await subSeats();
      expect(held.map((p) => p.user_id)).toEqual([U.b]);
      await ok(U.mod, 'PUT', `/games/730/physics/seats/${SEAT_B}`, { location: W.hall });
      expect(await subSeats()).toEqual([]);
    });

    it('a sub-thread seat that took part stays', async () => {
      await ok(U.mod, 'PUT', `/games/730/physics/seats/${SEAT_B}`, { location: W.door });
      const [held] = await rootQuery<{ seat_id: number }>('SELECT seat_id FROM Players WHERE game_id = 734');
      const room = (await rootQuery<{ id: number }>("INSERT INTO Chat_rooms (game_id, name, created) VALUES (734, 'Sub room', NOW()) RETURNING id"))[0]!.id;
      await rootQuery("INSERT INTO Chat_messages (room_id, user_id, seat_id, message, post_time) VALUES (?, ?, ?, 'hello', NOW())", [room, U.b, held!.seat_id]);
      await ok(U.mod, 'PUT', `/games/730/physics/seats/${SEAT_B}`, { location: W.hall });
      expect((await rootQuery('SELECT 1 FROM Players WHERE game_id = 734')).length).toBe(1);
      // Back in: the seat they hold there is reused, not doubled.
      await ok(U.mod, 'PUT', `/games/730/physics/seats/${SEAT_B}`, { location: W.door });
      expect((await rootQuery('SELECT 1 FROM Players WHERE game_id = 734')).length).toBe(1);
      await ok(U.mod, 'PUT', `/games/730/physics/seats/${SEAT_B}`, { location: W.hall });
    });
  });

  describe('deleting', () => {
    it('a location with a seat in it is refused; otherwise its links go and its items belong to nobody', async () => {
      await refused(U.mod, 'DELETE', `/games/730/physics/locations/${W.hall}`, undefined, 409, 'location_occupied');
      await ok(U.mod, 'PUT', `/games/730/physics/items/${W.lamp}`, { owner: { location: W.door } });
      await ok(U.mod, 'DELETE', `/games/730/physics/locations/${W.door}`);
      const s = await setup();
      expect(s.locations.some((l) => l.id === W.door)).toBe(false);
      expect(s.items.find((i) => i.id === W.lamp)!.locId).toBeNull();
      expect(s.exits.flatMap((e) => e.links).some((l) => l.from === W.door || l.to === W.door)).toBe(false);
    });

    it("an exit or item that players' orders name is kept", async () => {
      await rootQuery("INSERT INTO Move_orders (user_id, game_id, exit_id) VALUES (?, 730, ?)", [U.b, W.stairs]);
      await refused(U.mod, 'DELETE', `/games/730/physics/exits/${W.stairs}`, undefined, 409, 'exit_has_orders');
      await rootQuery("INSERT INTO Item_orders (user_id, game_id, item_id, target_id, target_type) VALUES (?, 730, ?, ?, 'loc')", [U.b, W.lamp, W.hall]);
      await refused(U.mod, 'DELETE', `/games/730/physics/items/${W.lamp}`, undefined, 409, 'item_has_orders');
      const lampTpl = (await setup()).items.find((i) => i.id === W.lamp)!.templateId!;
      await refused(U.mod, 'DELETE', `/games/730/physics/templates/${lampTpl}`, undefined, 409, 'item_has_orders');
    });

    it('an item: its holder loses its room', async () => {
      await ok(U.mod, 'DELETE', `/games/730/physics/items/${W.ring2}`);
      expect(await place(W.roomRing2, SEAT_A)).toMatchObject({ open: false });
      await refused(U.mod, 'DELETE', `/games/730/physics/items/${W.ring2}`, undefined, 404, 'item_not_found');
    });

    it('a template: its items go too, and exits it was the key of need none', async () => {
      const key = (await ok(U.mod, 'POST', '/games/730/physics/templates', { name: 'Key' })).id;
      await ok(U.mod, 'POST', '/games/730/physics/items', { template: key, owner: { location: W.cellar } });
      const gate = (await ok(U.mod, 'POST', '/games/730/physics/exits', { name: 'Gate', key })).id;
      await ok(U.mod, 'DELETE', `/games/730/physics/templates/${key}`);
      const s = await setup();
      expect(s.items.some((i) => i.templateId === key)).toBe(false);
      expect(s.templates.some((t) => t.id === key)).toBe(false);
      expect(s.exits.find((e) => e.id === gate)!.keyTemplateId).toBeNull();
    });
  });

  describe('export, import and copy', () => {
    /** A document without its keys (they are ids of the game it came from), for comparing two games' worlds. */
    function shape(doc: PhysicsDocument) {
      const rooms = new Map((doc.rooms ?? []).map((r) => [r.key, r.name]));
      const tpl = new Map((doc.templates ?? []).map((t) => [t.key, t.name]));
      const loc = new Map((doc.locations ?? []).map((l) => [l.key, l.name]));
      const sort = <T>(a: T[]) => a.map((x) => JSON.stringify(x)).sort();
      return {
        settings: doc.settings,
        schedule: doc.schedule,
        rooms: sort([...rooms.values()]),
        templates: sort((doc.templates ?? []).map(({ key: _k, room, ...t }) => ({ ...t, room: room === null ? null : rooms.get(room) }))),
        locations: sort((doc.locations ?? []).map(({ key: _k, room, ...l }) => ({ ...l, room: room === null ? null : rooms.get(room) }))),
        exits: sort(
          (doc.exits ?? []).map(({ key: _k, keyTemplate, links, ...e }) => ({
            ...e,
            keyTemplate: keyTemplate === null ? null : tpl.get(keyTemplate),
            links: sort(links.map((l) => [loc.get(l.from), loc.get(l.to)])),
          })),
        ),
        items: sort(
          (doc.items ?? []).map(({ template, room, location, ...i }) => ({
            ...i,
            template: template === null ? null : tpl.get(template),
            room: room === null ? null : rooms.get(room),
            location: location === null ? null : loc.get(location),
          })),
        ),
      };
    }

    it('export then import gives the same world in another game', async () => {
      const res = await call(U.mod, 'GET', '/games/730/physics/export');
      expect(res.statusCode, res.body).toBe(200);
      expect(res.headers['content-disposition']).toContain('physics-game-730.json');
      const doc = res.json() as PhysicsDocument;
      expect(doc).toMatchObject({ format: 'cassandra-physics', version: 1 });
      expect((doc.items ?? []).every((i) => i.location === null || (doc.locations ?? []).some((l) => l.key === i.location))).toBe(true);

      const before = (await setup(731)).locations.length;
      expect(before).toBe(0);
      const made = await ok<Record<string, number>>(U.mod, 'POST', '/games/731/physics/import', doc);
      expect(made).toEqual({
        rooms: doc.rooms!.length,
        templates: doc.templates!.length,
        locations: doc.locations!.length,
        exits: doc.exits!.length,
        items: doc.items!.length,
      });
      const again = (await ok<PhysicsDocument>(U.mod, 'GET', '/games/731/physics/export'));
      expect(shape(again)).toEqual(shape(doc));
      // Each imported room has every moderator of 731 in it.
      const rooms = await rootQuery<{ n: number }>(
        "SELECT COUNT(*) AS n FROM Chat_rooms r JOIN Chat_users cu ON cu.room_id = r.id AND cu.user_id = 1130 WHERE r.game_id = 731",
      );
      expect(Number(rooms[0]!.n)).toBe(doc.rooms!.length);
    });

    it('a broken file is refused whole', async () => {
      const base = { format: 'cassandra-physics', version: 1 };
      const loc = { key: 1, name: 'A', description: null, comment: null, room: 5, visibility: 'Full', lock: 'Off' };
      const count = async () => (await setup(731)).locations.length;
      const n = await count();
      await refused(U.mod, 'POST', '/games/731/physics/import', { ...base, locations: [loc] }, 400, 'bad_import');
      await refused(U.mod, 'POST', '/games/731/physics/import', { ...base, locations: [{ ...loc, room: null }, { ...loc, room: null }] }, 400, 'bad_import');
      await refused(U.mod, 'POST', '/games/731/physics/import', {
        ...base,
        locations: [{ ...loc, room: null }],
        exits: [{ key: 1, name: 'X', travelText: null, comment: null, keyTemplate: null, links: [{ from: 1, to: 2 }] }],
      }, 400, 'bad_import');
      expect(await count()).toBe(n);
    });

    it('a file over 1 MB is refused', async () => {
      const big = { format: 'cassandra-physics', version: 1, locations: [{ key: 1, name: 'A', description: 'x'.repeat(1_100_000), comment: null, room: null, visibility: 'Full', lock: 'Off' }] };
      const res = await call(U.mod, 'POST', '/games/731/physics/import', big);
      expect(res.statusCode).toBe(413);
    });

    it('copy: from a game you edit too', async () => {
      await refused(U.mod, 'POST', '/games/730/physics/copy', { fromGame: 735 }, 403, 'not_editor');
      const made = await ok<Record<string, number>>(U.comod, 'POST', '/games/730/physics/copy', { fromGame: 735 });
      expect(made).toEqual({ rooms: 0, templates: 1, locations: 2, exits: 1, items: 1 });
      const s = await setup();
      const hall = s.locations.find((l) => l.name === 'Source hall')!;
      const yard = s.locations.find((l) => l.name === 'Source yard')!;
      const door = s.exits.find((e) => e.name === 'Source door')!;
      expect(door.links).toEqual([{ from: hall.id, to: yard.id }, { from: yard.id, to: hall.id }].sort((x, y) => x.from - y.from));
      expect(s.templates.find((t) => t.id === door.keyTemplateId)!.name).toBe('Source key');
      expect(s.items.find((i) => i.name === 'Source key 1')!.locId).toBe(yard.id);
      expect(hall.description).toBe('<b>big</b>');
    });
  });

  describe('physics chats', () => {
    it('the mod-chat button makes "Physics Chat - <name>" rooms for a physics game', async () => {
      expect(await ok(U.mod, 'POST', '/games/731/chat/setup/mod-chats', { kind: 'physics' })).toEqual({ created: 1 });
      const [room] = await rootQuery<{ name: string }>('SELECT r.name FROM Seats s JOIN Chat_rooms r ON r.id = s.modchat_id WHERE s.id = 73101');
      expect(room!.name).toBe('Physics Chat - PhA');
    });
  });
});
