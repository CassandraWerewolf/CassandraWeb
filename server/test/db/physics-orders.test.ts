// Physics orders (phase 6) through the real HTTP app, real logins and the
// real procedures, and the jobs service's physics round, on the test data
// (fixtures.sql: users 2032-2039, games 2024-2026). Each test starts from
// the same world: reset() puts the items, the seats and the orders back.
// Rule tests only: physics stays off on the old site, so there's nothing to
// compare with.
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { ItemOrdersResult, MoveOrderResult, PhysicsMe, PhysicsOrders, PhysicsRunResult } from 'cassy-shared/api';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { callProc } from '../../src/db/callProc.ts';
import { physicsRound } from '../../src/jobs/physics.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = { mod: 2032, ann: 2033, ben: 2034, cal: 2035, dan: 2036, eve: 2037, out: 2038, staff: 2039 } as const;
const NAMES: Record<number, string> = {
  [U.mod]: 'Po Mod',
  [U.ann]: 'Po Ann',
  [U.ben]: 'Po Ben',
  [U.cal]: 'Po Cal',
  [U.dan]: 'Po Dan',
  [U.eve]: 'Po Eve',
  [U.out]: 'Po Out',
  [U.staff]: 'Po Staff',
};
const G = 2024;
const SEAT = { ann: 202401, ben: 202402, cal: 202403, dan: 202404 } as const;
const MODCHAT = { ann: 202401, ben: 202402, dan: 202404 } as const;
const LOC = { hall: 202401, garden: 202402, vault: 202403 } as const;
const EXIT = { gate: 202401, vault: 202402 } as const;
const ITEM = { lamp: 202401, rock: 202402, note: 202403, statue: 202404, key: 202405, whisper: 202406, coin: 202407, ghost: 202408 } as const;
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };

const app = buildApp({ logLevel: 'silent', trustProxy: false, physics: true }, {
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

async function ok<T>(who: number, method: Method, url: string, payload?: unknown): Promise<T> {
  const res = await call(who, method, url, payload);
  expect(res.statusCode, `${method} ${url}: ${res.body}`).toBe(200);
  return res.json() as T;
}

async function refused(who: number, method: Method, url: string, payload: unknown, status: number, error: string) {
  const res = await call(who, method, url, payload);
  expect(res.statusCode, `${method} ${url}: ${res.body}`).toBe(status);
  expect(res.json().error).toBe(error);
}

const me = (who: number, game = G) => ok<PhysicsMe>(who, 'GET', `/games/${game}/physics/me`);
const move = (who: number, exit: number, game = G) => ok<MoveOrderResult>(who, 'POST', `/games/${game}/physics/orders/move`, { exit });
const items = (who: number, orders: unknown[], game = G) => ok<ItemOrdersResult>(who, 'POST', `/games/${game}/physics/orders/items`, { orders });
const run = (kind: 'items' | 'moves', game = G) => ok<PhysicsRunResult>(U.mod, 'POST', `/games/${game}/physics/run`, { kind });

/** Lines in a room, oldest first: kind, who, text. */
const lines = async (room: number) =>
  (
    await rootQuery<{ kind: string; user_id: number; message: string }>(
      'SELECT kind, user_id, message FROM Chat_messages WHERE room_id = ? ORDER BY id',
      [room],
    )
  ).map((r) => `${r.kind} ${r.user_id}: ${r.message}`);

const seat = async (id: number) =>
  (await rootQuery<{ loc_id: number | null; phys_moves: number }>('SELECT loc_id, phys_moves FROM Seats WHERE id = ?', [id]))[0]!;
const item = async (id: number) =>
  (await rootQuery<{ seat_id: number | null; loc_id: number | null }>('SELECT seat_id, loc_id FROM Items WHERE id = ?', [id]))[0]!;
const moveOutcomes = async () =>
  (await rootQuery<{ seat_id: number; status: string; outcome: string | null }>(
    'SELECT seat_id, status, outcome FROM Move_orders WHERE game_id = ? ORDER BY id',
    [G],
  )).map((r) => `${r.seat_id} ${r.status} ${r.outcome}`);
const itemOutcomes = async () =>
  (await rootQuery<{ seat_id: number; item_id: number; kind: string; status: string; outcome: string | null }>(
    'SELECT seat_id, item_id, kind, status, outcome FROM Item_orders WHERE game_id = ? ORDER BY id',
    [G],
  )).map((r) => `${r.seat_id} ${r.kind} ${r.item_id} ${r.status} ${r.outcome}`);

/** The same world for every test. */
async function reset() {
  await rootQuery('DELETE FROM Move_orders WHERE game_id IN (2024, 2026)');
  await rootQuery('DELETE FROM Item_orders WHERE game_id IN (2024, 2026)');
  await rootQuery('DELETE FROM Physics_processing WHERE game_id IN (2024, 2026)');
  await rootQuery('DELETE FROM Chat_messages WHERE room_id IN (202401, 202402, 202403, 202404, 202601)');
  await rootQuery('DELETE FROM Items WHERE game_id IN (2024, 2026)');
  await rootQuery('DELETE FROM Players WHERE seat_id = 202404 AND holder_number > 1');
  await rootQuery(
    `INSERT INTO Items (id, template_id, game_id, name, seat_id, loc_id, visibility, mobility) VALUES
      (202401,NULL,2024,'Lamp',NULL,202401,'obvious','mobile'),
      (202402,NULL,2024,'Rock',NULL,202401,'obvious','heavy'),
      (202403,NULL,2024,'Note',NULL,202401,'hide','mobile'),
      (202404,NULL,2024,'Statue',NULL,202401,'obvious','fixed'),
      (202405,202401,2024,'Vault key 1',NULL,202402,'conceal','mobile'),
      (202406,NULL,2024,'Whisper',202402,NULL,'obvious','nonphys'),
      (202407,NULL,2024,'Coin',202401,NULL,'obvious','mobile'),
      (202408,NULL,2024,'Ghost',NULL,202401,'invis','mobile'),
      (202601,NULL,2026,'Pin',NULL,202601,'obvious','mobile')`,
  );
  await rootQuery(
    `UPDATE Seats SET loc_id = CASE id WHEN 202404 THEN 202402 WHEN 202601 THEN 202601 ELSE 202401 END,
       phys_moves = 0, phys_move_limit = NULL, phys_item_limit = NULL,
       death_phase = CASE id WHEN 202403 THEN 'Night' WHEN 202404 THEN 'Alive' ELSE NULL END
     WHERE game_id IN (2024, 2026)`,
  );
  await rootQuery(
    "UPDATE Games SET status = 'In Progress', phase = 'day', day = 1, phys_move_limit = NULL, phys_item_limit = NULL WHERE id IN (2024, 2026)",
  );
}

describe.runIf(withFixtures)('physics orders (phase 6)', () => {
  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 2032 AND 2039', [php.bcrypt_y.hash]);
    for (const id of Object.values(U)) cookies[id] = await login(id);
  });
  beforeEach(reset);
  afterAll(async () => {
    await reset();
    await rootQuery('DELETE FROM Remember_tokens WHERE user_id BETWEEN 2032 AND 2039');
    await app.close();
  });

  describe('the order form', () => {
    it('shows where the seat stands and only what it may do', async () => {
      const m = await me(U.ann);
      expect(m).toMatchObject({ seat: SEAT.ann, location: { id: LOC.hall, name: 'Hall', description: 'A <i>long</i> hall' }, movesUsed: 0 });
      expect(m.moveLimit).toBeNull();
      // The Vault door needs a key Ann doesn't hold.
      expect(m.exits).toEqual([{ id: EXIT.gate, name: 'Garden gate' }]);
      // Obvious and concealed, not fixed: no Note (hidden), Statue (fixed) or Ghost (invisible).
      expect(m.itemsHere.map((i) => i.name)).toEqual(['Lamp', 'Rock']);
      expect(m.myItems.map((i) => i.name)).toEqual(['Coin']);
      // Living seats but her own: not Cal (dead); Dan counts as alive ('Alive').
      expect(m.seats).toEqual([
        { id: SEAT.ben, name: 'Po Ben', here: true },
        { id: SEAT.dan, name: 'Po Dan', here: false },
      ]);
      expect(m.moveOrder).toBeNull();
      expect(m.itemOrders).toEqual([]);
      expect(m.schedule).toEqual([]);
    });

    it('a key held opens its door; the schedule says when orders run next', async () => {
      await rootQuery('UPDATE Items SET seat_id = ?, loc_id = NULL WHERE id = ?', [SEAT.ann, ITEM.key]);
      await rootQuery("INSERT INTO Physics_processing (game_id, type, frequency, minute, hour, last_run) VALUES (2024,'movement','hourly',15,NULL,NOW()),(2024,'item','immediate',0,NULL,NOW())");
      const m = await me(U.ann);
      expect(m.exits.map((e) => e.name)).toEqual(['Garden gate', 'Vault door']);
      const moves = m.schedule.find((s) => s.type === 'movement')!;
      expect(moves.frequency).toBe('hourly');
      expect(Temporal.Instant.from(moves.next!).toZonedDateTimeISO('America/Chicago').minute).toBe(15);
      expect(m.schedule.find((s) => s.type === 'item')).toEqual({ type: 'item', frequency: 'immediate', next: null });
    });

    it('who may: a living seat of a game In Progress', async () => {
      await refused(U.cal, 'GET', `/games/${G}/physics/me`, undefined, 409, 'dead');
      await refused(U.out, 'GET', `/games/${G}/physics/me`, undefined, 403, 'no_seat');
      await refused(U.mod, 'GET', `/games/${G}/physics/me`, undefined, 403, 'no_seat');
      await refused(U.ann, 'GET', '/games/2025/physics/me', undefined, 403, 'no_seat');
      await refused(U.ann, 'GET', '/games/999999/physics/me', undefined, 404, 'game_not_found');
      await refused(U.cal, 'POST', `/games/${G}/physics/orders/move`, { exit: EXIT.gate }, 409, 'dead');
      await refused(U.out, 'POST', `/games/${G}/physics/orders/items`, { orders: [{ item: ITEM.lamp, kind: 'pickup' }] }, 403, 'no_seat');
    });
  });

  describe('move orders', () => {
    it('one active order per seat, written to its mod chat; cancel', async () => {
      await refused(U.ann, 'POST', `/games/${G}/physics/orders/move`, { exit: EXIT.vault }, 400, 'bad_exit');
      await refused(U.ann, 'POST', `/games/${G}/physics/orders/move`, { exit: 999999 }, 400, 'bad_exit');
      const first = await move(U.ann, EXIT.gate);
      expect(first).toMatchObject({ processed: false, outcome: null, message: null });
      await move(U.ann, EXIT.gate);
      expect((await me(U.ann)).moveOrder).toMatchObject({ exit: EXIT.gate, exitName: 'Garden gate' });
      expect(await moveOutcomes()).toEqual([`${SEAT.ann} canceled null`, `${SEAT.ann} active null`]);
      expect(await ok<MoveOrderResult>(U.ann, 'DELETE', `/games/${G}/physics/orders/move`)).toMatchObject({ order: null, processed: false });
      await refused(U.ann, 'DELETE', `/games/${G}/physics/orders/move`, undefined, 409, 'nothing_to_cancel');
      expect(await lines(MODCHAT.ann)).toEqual([
        `order ${U.ann}: <b>Move: Garden gate</b>`,
        `order ${U.ann}: <b>Move: Garden gate</b>`,
        `order ${U.ann}: <b>Move order canceled</b>`,
      ]);
    });

    it('carried out oldest first: travel text, a move used; refused with a reason', async () => {
      await move(U.ann, EXIT.gate);
      await move(U.ben, EXIT.gate);
      await move(U.dan, EXIT.gate);
      // Ben picks up the heavy Rock after giving his order.
      await rootQuery('UPDATE Items SET seat_id = ?, loc_id = NULL WHERE id = ?', [SEAT.ben, ITEM.rock]);
      expect(await run('moves')).toEqual({ done: 2, refused: 1 });
      expect(await seat(SEAT.ann)).toEqual({ loc_id: LOC.garden, phys_moves: 1 });
      expect(await seat(SEAT.ben)).toEqual({ loc_id: LOC.hall, phys_moves: 0 });
      expect(await seat(SEAT.dan)).toEqual({ loc_id: LOC.hall, phys_moves: 1 });
      expect(await moveOutcomes()).toEqual([`${SEAT.ann} processed done`, `${SEAT.ben} processed too_heavy`, `${SEAT.dan} processed done`]);
      const ann = await lines(MODCHAT.ann);
      expect(ann).toContain('notice 306: You walk through the gate.');
      expect(ann.some((l) => l.startsWith('notice 306: ') && l.includes('Garden'))).toBe(true);
      expect(await lines(MODCHAT.ben)).toContain('notice 306: You try to move, but you are holding too much!');
      expect(await run('moves')).toEqual({ done: 0, refused: 0 });
    });

    it('the move limit: the seat\'s own, else the game\'s', async () => {
      await rootQuery('UPDATE Games SET phys_move_limit = 1 WHERE id = ?', [G]);
      await rootQuery('UPDATE Seats SET phys_moves = 1 WHERE id IN (?, ?)', [SEAT.ann, SEAT.ben]);
      await rootQuery('UPDATE Seats SET phys_move_limit = 2 WHERE id = ?', [SEAT.ben]);
      await move(U.ann, EXIT.gate);
      await move(U.ben, EXIT.gate);
      expect(await run('moves')).toEqual({ done: 1, refused: 1 });
      expect(await moveOutcomes()).toEqual([`${SEAT.ann} processed exhausted`, `${SEAT.ben} processed done`]);
      expect(await lines(MODCHAT.ann)).toContain('notice 306: You are too exhausted to travel any further for now.');
      expect(await seat(SEAT.ann)).toEqual({ loc_id: LOC.hall, phys_moves: 1 });
    });

    it('checked again when carried out: the key, the place, the seat alive (old bugs)', async () => {
      await rootQuery('UPDATE Items SET seat_id = ?, loc_id = NULL WHERE id = ?', [SEAT.ann, ITEM.key]);
      await move(U.ann, EXIT.vault);
      await move(U.ben, EXIT.gate);
      await move(U.dan, EXIT.gate);
      // Ann drops the key, Ben is moved to the Vault, Dan dies.
      await rootQuery('UPDATE Items SET seat_id = NULL, loc_id = ? WHERE id = ?', [LOC.hall, ITEM.key]);
      await rootQuery('UPDATE Seats SET loc_id = ? WHERE id = ?', [LOC.vault, SEAT.ben]);
      await rootQuery("UPDATE Seats SET death_phase = 'Day', death_day = 1 WHERE id = ?", [SEAT.dan]);
      expect(await run('moves')).toEqual({ done: 0, refused: 3 });
      expect(await moveOutcomes()).toEqual([`${SEAT.ann} processed no_key`, `${SEAT.ben} processed no_exit`, `${SEAT.dan} processed dead`]);
      expect(await lines(MODCHAT.ann)).toContain('notice 306: You need the right key to go that way.');
      expect(await lines(MODCHAT.ben)).toContain("notice 306: You can't go that way from where you are.");
      expect((await seat(SEAT.ann)).phys_moves).toBe(0);
    });

    it('belong to the seat: a replacement sees and inherits them', async () => {
      await move(U.dan, EXIT.gate);
      await rootQuery('INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (?, ?, ?, 2)', [SEAT.dan, G, U.eve]);
      await refused(U.dan, 'GET', `/games/${G}/physics/me`, undefined, 403, 'no_seat');
      expect((await me(U.eve)).moveOrder).toMatchObject({ exit: EXIT.gate });
      expect(await run('moves')).toEqual({ done: 1, refused: 0 });
      expect(await seat(SEAT.dan)).toMatchObject({ loc_id: LOC.hall });
      const [row] = await rootQuery<{ user_id: number }>('SELECT user_id FROM Move_orders WHERE seat_id = ?', [SEAT.dan]);
      expect(row!.user_id).toBe(U.dan);
    });

    it('at once when the game processes moves immediately', async () => {
      await rootQuery("INSERT INTO Physics_processing (game_id, type, frequency, minute, hour, last_run) VALUES (2024,'movement','immediate',0,NULL,NOW())");
      expect(await move(U.ann, EXIT.gate)).toMatchObject({ processed: true, outcome: 'done', message: null });
      expect(await seat(SEAT.ann)).toEqual({ loc_id: LOC.garden, phys_moves: 1 });
      await rootQuery('UPDATE Items SET seat_id = ?, loc_id = NULL WHERE id = ?', [SEAT.ben, ITEM.rock]);
      expect(await move(U.ben, EXIT.gate)).toMatchObject({
        processed: true,
        outcome: 'too_heavy',
        message: 'You try to move, but you are holding too much!',
      });
    });
  });

  describe('item orders', () => {
    it('checks every order before saving any', async () => {
      const bad = async (orders: unknown[], status: number, error: string) => {
        await refused(U.ann, 'POST', `/games/${G}/physics/orders/items`, { orders }, status, error);
        expect(await itemOutcomes()).toEqual([]);
      };
      const lamp = { item: ITEM.lamp, kind: 'pickup' };
      await bad([lamp, { item: ITEM.note, kind: 'pickup' }], 404, 'item_not_found'); // hidden
      await bad([lamp, { item: ITEM.ghost, kind: 'pickup' }], 404, 'item_not_found'); // invisible
      await bad([lamp, { item: ITEM.statue, kind: 'pickup' }], 404, 'item_not_found'); // fixed
      await bad([lamp, { item: ITEM.key, kind: 'pickup' }], 404, 'item_not_found'); // in the Garden
      await bad([{ item: ITEM.lamp, kind: 'drop' }], 404, 'item_not_found'); // not held
      await bad([{ item: ITEM.whisper, kind: 'drop' }], 404, 'item_not_found'); // Ben's
      await bad([lamp, lamp], 400, 'bad_item_order');
      await bad([{ item: ITEM.coin, kind: 'pass' }], 400, 'bad_item_order');
      await bad([{ item: ITEM.coin, kind: 'drop', target: SEAT.ben }], 400, 'bad_item_order');
      await bad([{ item: ITEM.coin, kind: 'pass', target: SEAT.dan }], 400, 'bad_target'); // in the Garden
      await bad([{ item: ITEM.coin, kind: 'pass', target: SEAT.cal }], 400, 'bad_target'); // dead
      await bad([{ item: ITEM.coin, kind: 'pass', target: SEAT.ann }], 400, 'bad_target'); // herself
      await bad([{ item: ITEM.coin, kind: 'pass', target: 202501 }], 400, 'bad_target'); // another game
      await bad([{ item: ITEM.coin, kind: 'keep' }], 409, 'nothing_to_cancel');
      await refused(U.ann, 'POST', `/games/${G}/physics/orders/items`, { orders: [] }, 400, 'bad_request');
      await refused(U.ann, 'POST', `/games/${G}/physics/orders/items`, { orders: [{ item: ITEM.lamp, kind: 'take' }] }, 400, 'bad_request');
    });

    it('pick up, pass (a non-physical item anywhere), drop; each to the mod chat; carried out in order', async () => {
      const r = await items(U.ann, [
        { item: ITEM.lamp, kind: 'pickup' },
        { item: ITEM.coin, kind: 'pass', target: SEAT.ben },
      ]);
      expect(r.results.map((x) => [x.kind, x.canceled, x.outcome])).toEqual([
        ['pickup', false, null],
        ['pass', false, null],
      ]);
      await items(U.ben, [{ item: ITEM.whisper, kind: 'pass', target: SEAT.dan }]);
      expect(await lines(MODCHAT.ann)).toEqual([`order ${U.ann}: <b>Pickup Lamp</b>`, `order ${U.ann}: <b>Pass Coin to Po Ben</b>`]);
      expect((await me(U.ann)).itemOrders.map((o) => [o.itemName, o.kind, o.targetName])).toEqual([
        ['Lamp', 'pickup', null],
        ['Coin', 'pass', 'Po Ben'],
      ]);
      expect(await run('items')).toEqual({ done: 3, refused: 0 });
      expect(await item(ITEM.lamp)).toEqual({ seat_id: SEAT.ann, loc_id: null });
      expect(await item(ITEM.coin)).toEqual({ seat_id: SEAT.ben, loc_id: null });
      expect(await item(ITEM.whisper)).toEqual({ seat_id: SEAT.dan, loc_id: null });
      await items(U.ann, [{ item: ITEM.lamp, kind: 'drop' }]);
      expect(await lines(MODCHAT.ann)).toContain(`order ${U.ann}: <b>Drop Lamp</b>`);
      expect(await run('items')).toEqual({ done: 1, refused: 0 });
      expect(await item(ITEM.lamp)).toEqual({ seat_id: null, loc_id: LOC.hall });
    });

    it('a new order replaces the item\'s order; keep cancels it', async () => {
      await items(U.ann, [{ item: ITEM.coin, kind: 'drop' }]);
      const r = await items(U.ann, [{ item: ITEM.coin, kind: 'pass', target: SEAT.ben }]);
      expect(r.results[0]).toMatchObject({ canceled: true, order: expect.any(Number) });
      const k = await ok<ItemOrdersResult>(U.ann, 'DELETE', `/games/${G}/physics/orders/items/${ITEM.coin}`);
      expect(k.results[0]).toMatchObject({ kind: 'keep', order: null, canceled: true });
      await refused(U.ann, 'DELETE', `/games/${G}/physics/orders/items/${ITEM.coin}`, undefined, 409, 'nothing_to_cancel');
      expect(await itemOutcomes()).toEqual([`${SEAT.ann} drop ${ITEM.coin} canceled null`, `${SEAT.ann} pass ${ITEM.coin} canceled null`]);
      expect((await lines(MODCHAT.ann)).at(-1)).toBe(`order ${U.ann}: <b>Keep Coin</b>`);
    });

    it('checked again when carried out, with the reason (old bugs: hidden items, dead seats, nowhere)', async () => {
      await items(U.ann, [{ item: ITEM.lamp, kind: 'pickup' }]);
      await items(U.ben, [{ item: ITEM.lamp, kind: 'pickup' }, { item: ITEM.rock, kind: 'pickup' }]);
      await items(U.dan, [{ item: ITEM.key, kind: 'pickup' }]);
      // The moderator hides the Rock; Dan dies.
      await rootQuery("UPDATE Items SET visibility = 'hide' WHERE id = ?", [ITEM.rock]);
      await rootQuery("UPDATE Seats SET death_phase = 'Night', death_day = 1 WHERE id = ?", [SEAT.dan]);
      expect(await run('items')).toEqual({ done: 1, refused: 3 });
      expect(await itemOutcomes()).toEqual([
        `${SEAT.ann} pickup ${ITEM.lamp} processed done`,
        `${SEAT.ben} pickup ${ITEM.lamp} processed not_here`,
        `${SEAT.ben} pickup ${ITEM.rock} processed hidden`,
        `${SEAT.dan} pickup ${ITEM.key} processed dead`,
      ]);
      expect(await lines(MODCHAT.ben)).toContain('notice 306: That item is no longer here.');
      expect(await item(ITEM.key)).toEqual({ seat_id: null, loc_id: LOC.garden });
    });

    it('passing: the target alive, in the same place, with room; dropping: somewhere to drop it', async () => {
      await rootQuery('UPDATE Games SET phys_item_limit = 1 WHERE id = ?', [G]);
      await items(U.ann, [{ item: ITEM.coin, kind: 'pass', target: SEAT.ben }]);
      await rootQuery('UPDATE Items SET seat_id = ?, loc_id = NULL WHERE id = ?', [SEAT.ann, ITEM.lamp]);
      await items(U.ann, [{ item: ITEM.lamp, kind: 'drop' }]);
      // Ben already holds the Whisper (limit 1); Ann wanders off to nowhere.
      await rootQuery('UPDATE Seats SET loc_id = NULL WHERE id = ?', [SEAT.ann]);
      expect(await run('items')).toEqual({ done: 0, refused: 2 });
      expect(await itemOutcomes()).toEqual([`${SEAT.ann} pass ${ITEM.coin} processed apart`, `${SEAT.ann} drop ${ITEM.lamp} processed nowhere`]);
      expect(await lines(MODCHAT.ann)).toEqual(expect.arrayContaining(['notice 306: You were unable to pass an item.', 'notice 306: You have nowhere to drop that.']));
      expect(await item(ITEM.lamp)).toEqual({ seat_id: SEAT.ann, loc_id: null });

      await rootQuery('UPDATE Seats SET loc_id = ? WHERE id = ?', [LOC.hall, SEAT.ann]);
      await items(U.ann, [{ item: ITEM.coin, kind: 'pass', target: SEAT.ben }]);
      await items(U.ann, [{ item: ITEM.rock, kind: 'pickup' }]);
      await items(U.ben, [{ item: ITEM.whisper, kind: 'pass', target: SEAT.dan }]);
      await rootQuery("UPDATE Seats SET death_phase = 'Day', death_day = 1 WHERE id = ?", [SEAT.dan]);
      expect(await run('items')).toEqual({ done: 0, refused: 3 });
      expect((await itemOutcomes()).slice(2)).toEqual([
        `${SEAT.ann} pass ${ITEM.coin} processed too_many`,
        `${SEAT.ann} pickup ${ITEM.rock} processed too_many`,
        `${SEAT.ben} pass ${ITEM.whisper} processed target_gone`,
      ]);
      expect(await lines(MODCHAT.ann)).toContain('notice 306: You cannot hold any more items.');
      // The seat's own limit beats the game's.
      await rootQuery('UPDATE Seats SET phys_item_limit = 5 WHERE id = ?', [SEAT.ann]);
      await items(U.ann, [{ item: ITEM.rock, kind: 'pickup' }]);
      expect(await run('items')).toEqual({ done: 1, refused: 0 });
    });

    it('at once when the game processes items immediately, in the order given', async () => {
      await rootQuery("INSERT INTO Physics_processing (game_id, type, frequency, minute, hour, last_run) VALUES (2024,'item','immediate',0,NULL,NOW())");
      await rootQuery('UPDATE Games SET phys_item_limit = 2 WHERE id = ?', [G]);
      const r = await items(U.ann, [
        { item: ITEM.lamp, kind: 'pickup' },
        { item: ITEM.rock, kind: 'pickup' },
      ]);
      expect(r.results.map((x) => [x.outcome, x.message])).toEqual([
        ['done', null],
        ['too_many', 'You cannot hold any more items.'],
      ]);
      expect(await item(ITEM.lamp)).toEqual({ seat_id: SEAT.ann, loc_id: null });
    });
  });

  describe('the moderators', () => {
    it('see every order with what came of it; only they may', async () => {
      await move(U.ann, EXIT.gate);
      await items(U.ben, [{ item: ITEM.lamp, kind: 'pickup' }]);
      await run('moves');
      const o = await ok<PhysicsOrders>(U.mod, 'GET', `/games/${G}/physics/orders`);
      expect(o.moves).toEqual([
        expect.objectContaining({ seat: SEAT.ann, seatName: 'Po Ann', sentBy: 'Po Ann', exitName: 'Garden gate', status: 'processed', outcome: 'done' }),
      ]);
      expect(o.moves[0]!.time).toMatch(/Z$/);
      expect(o.items).toEqual([expect.objectContaining({ seat: SEAT.ben, itemName: 'Lamp', kind: 'pickup', status: 'active', outcome: null })]);
      for (const who of [U.ann, U.out, U.staff]) await refused(who, 'GET', `/games/${G}/physics/orders`, undefined, 403, 'not_editor');
      for (const who of [U.ann, U.staff]) await refused(who, 'POST', `/games/${G}/physics/run`, { kind: 'items' }, 403, 'not_editor');
      await refused(U.mod, 'POST', '/games/2025/physics/run', { kind: 'items' }, 409, 'not_in_progress');
      await refused(U.mod, 'POST', `/games/${G}/physics/run`, { kind: 'both' }, 400, 'bad_request');
    });
  });

  describe('the jobs round', () => {
    it('runs each due schedule once per slot, items before moves, only for games In Progress', async () => {
      await rootQuery(
        "INSERT INTO Physics_processing (game_id, type, frequency, minute, hour, last_run) VALUES (2026,'movement','15mins',0,NULL,NULL),(2026,'item','hourly',0,NULL,'2026-01-01 00:00:00')",
      );
      await items(U.ann, [{ item: 202601, kind: 'pickup' }], 2026);
      const log: string[] = [];
      const first = await physicsRound((l) => log.push(l), { gameId: 2026 });
      expect(first.runs.map((r) => [r.type, r.claimed, r.done, r.refused])).toEqual([
        ['item', true, 1, 0],
        ['movement', true, 0, 0],
      ]);
      expect(first.changed).toBe(1);
      expect(log).toHaveLength(2);
      expect(await item(202601)).toEqual({ seat_id: 202601, loc_id: null });
      expect((await physicsRound(() => {}, { gameId: 2026 })).runs).toEqual([]);

      // A slot already claimed (another copy, or a changed schedule) isn't run again.
      const [row] = await rootQuery<{ last_run: string }>("SELECT last_run FROM Physics_processing WHERE game_id = 2026 AND type = 'item'");
      const [again] = await callProc('jobs', 'physics_run', [2026, 'item', '2030-01-01 00:00:00', '2026-01-01 00:00:00']);
      expect(again).toMatchObject({ claimed: 0 });
      expect((await rootQuery<{ last_run: string }>("SELECT last_run FROM Physics_processing WHERE game_id = 2026 AND type = 'item'"))[0]!.last_run).toBe(row!.last_run);

      // Not In Progress: not listed; claimed but nothing carried out if it changed meanwhile.
      await rootQuery("UPDATE Games SET status = 'Finished' WHERE id = 2026");
      const listed = await callProc<{ game_id: number }>('jobs', 'physics_schedules');
      expect(listed.some((r) => Number(r.game_id) === 2026)).toBe(false);
      await rootQuery("INSERT INTO Item_orders (user_id, seat_id, game_id, item_id, kind) VALUES (?, 202601, 2026, 202601, 'drop')", [U.ann]);
      const [late] = await callProc('jobs', 'physics_run', [2026, 'item', '2030-01-01 00:00:00', row!.last_run]);
      expect(late).toMatchObject({ claimed: 1, done: 0, refused: 0 });
    });
  });
});
