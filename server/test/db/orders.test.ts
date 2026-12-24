// The game order rules (sql/procedures/orders/, through src/orders/rules.ts):
// your order form, targets, rooms, today's orders and history, giving and
// cancelling orders, locking, the game card status, and the moderator's log
// and setup. Test data: users 984-993, game 524, rooms 640-645 (fixtures.sql).
// The reads run first; then the changes: test data only.
import { describe, expect, it } from 'vitest';
import { accountFor, type RequestAuth } from '../../src/api/session.ts';
import { ProcRefusal } from '../../src/db/callProc.ts';
import {
  orderCurrent,
  orderHistory,
  orderLog,
  orderRooms,
  orderSetLock,
  orderSetupGet,
  orderSetupSet,
  orderStatus,
  orderSubmit,
  orderTargets,
  orderView,
} from '../../src/orders/rules.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

useCallProc();

const U = {
  mod: 984,
  wolfA: 985,
  wolfB: 986,
  seer: 987,
  dead: 988,
  medium: 989,
  first: 990,
  second: 991,
  twice: 992,
  goneB: 993,
  outsider: 978,
  chatPlayer: 972,
  chatMod: 970,
} as const;
const GAME = 524;

const as = (id: number, level: 1 | 2 | 3 = 3): RequestAuth => {
  const user = { id, name: `user ${id}`, level };
  return { user, token: null, account: accountFor(user), ip: null, blocked: false };
};
const refused = (name: string, code: string) => new ProcRefusal(name, code);
const submit = (code: string) => refused('order_submit', code);
/** The newest chat message id now: the order lines a test posts come after it. */
const now = async () => Number((await rootQuery<{ id: number | null }>('SELECT MAX(id) AS id FROM Chat_messages'))[0]?.id ?? 0);
const lines = (afterId: number) =>
  rootQuery<{ room_id: number; seat_id: number | null; kind: string; message: string }>(
    "SELECT room_id, seat_id, kind, message FROM Chat_messages WHERE kind = 'order' AND id > ? AND room_id BETWEEN 640 AND 645 ORDER BY id",
    [afterId],
  );

describe.runIf(withFixtures)('orders: your form, targets, rooms, orders and history', () => {
  it('shows your actions (trimmed, blanks left out) and settings', async () => {
    expect(await orderView(as(U.wolfA), GAME)).toEqual({
      day: 2,
      phase: 'day',
      actions: ['Kill', 'Watch'],
      targetType: 'alive',
      noteAllowed: true,
      groupName: 'Wolves',
      locked: false,
      alive: true,
    });
    expect((await orderView(as(U.dead), GAME)).alive).toBe(false);
  });

  it('refuses anyone without a seat now, and games not In Progress', async () => {
    for (const [user, game] of [
      [U.outsider, GAME],
      [U.mod, GAME],
      [U.first, GAME],
      [U.goneB, GAME],
      [U.chatPlayer, 521],
      [U.chatPlayer, 522],
      [U.chatPlayer, 523],
    ] as const) {
      await expect(orderView(as(user), game)).rejects.toEqual(refused('order_view', 'no_seat'));
    }
  });

  it('gives a person holding two seats the living one', async () => {
    expect((await orderView(as(U.twice), GAME)).actions).toEqual(['Guard']);
  });

  it('lists targets: holders now, by name, living or dead as the setup says; the day kill victim first by day', async () => {
    const names = async (user: number) => (await orderTargets(as(user), GAME)).map((t) => [t.name, t.status]);
    expect(await names(U.wolfA)).toEqual([
      ['OrderMedium', 'Living'],
      ['OrderSecond', 'Living'],
      ['OrderSeer', 'Living'],
      ['OrderTwice', 'Living'],
      ['OrderWolfA', 'Living'],
      ['OrderWolfB', 'Living'],
    ]);
    expect(await orderTargets(as(U.medium), GAME)).toEqual([
      { targetId: null, daykill: true, name: "Today's day kill victim", status: 'Day kill' },
      { targetId: U.dead, daykill: false, name: 'OrderDead', status: 'Dead' },
    ]);
    expect((await names(U.seer)).map(([n]) => n)).toEqual([
      'OrderDead',
      'OrderMedium',
      'OrderSecond',
      'OrderSeer',
      'OrderTwice',
      'OrderWolfA',
      'OrderWolfB',
    ]);
  });

  it('lists only rooms you could post in now: not a locked room, a locked place or a closed window', async () => {
    expect(await orderRooms(as(U.wolfA), GAME)).toEqual([
      { roomId: 640, name: 'Mod chat - OrderWolfA', defaultOn: true },
      { roomId: 641, name: 'Wolves', defaultOn: false },
    ]);
    expect((await orderRooms(as(U.seer), GAME)).map((r) => r.roomId)).toEqual([644]);
  });

  it("shows today's orders: your seat's, your group's, and what the seat ordered before you took it", async () => {
    expect(await orderCurrent(as(U.wolfA), GAME)).toEqual([
      { id: 70003, player: 'OrderWolfB', mine: false, action: 'Kill', target: 'OrderMedium', daykill: false, note: '', at: expect.any(String) },
    ]);
    expect(await orderCurrent(as(U.second), GAME)).toEqual([
      expect.objectContaining({ id: 70001, player: 'OrderFirst', mine: true, action: 'Protect', target: 'OrderWolfA' }),
    ]);
    expect(await orderCurrent(as(U.seer), GAME)).toEqual([]);
  });

  it('shows the history newest first; an old-style cancel without its target and note', async () => {
    expect((await orderHistory(as(U.wolfA), GAME)).map((o) => [o.id, o.day, o.player, o.mine])).toEqual([
      [70003, 2, 'OrderWolfB', false],
      [70002, 1, 'OrderWolfA', true],
    ]);
    expect(await orderHistory(as(U.seer), GAME)).toEqual([
      expect.objectContaining({ id: 70004, cancelled: true, target: null, note: '', daykill: false }),
    ]);
  });

  it('gives each running game where you hold a seat: actions, how many have an order in, the lock', async () => {
    expect(await orderStatus(as(U.wolfA))).toEqual([{ gameId: GAME, actionCount: 2, orderCount: 1, locked: false, alive: true }]);
    expect(await orderStatus(as(U.twice))).toEqual([{ gameId: GAME, actionCount: 1, orderCount: 0, locked: false, alive: true }]);
    expect(await orderStatus(as(U.first))).toEqual([]);
  });
});

describe.runIf(withFixtures)('orders: giving, cancelling and locking', () => {
  it('gives an order from the seat and posts it as an order line from your place in each room', async () => {
    const since = await now();
    const posted = await orderSubmit(as(U.wolfA), GAME, { action: 'Kill', targetId: U.seer, note: '<i>quietly</i>', roomIds: [641, 640, 641] });
    expect(posted.messages.map((m) => m.roomId)).toEqual([640, 641]);
    const [row] = await rootQuery<{ seat_id: number; user_id: number; target_id: number; cancel: number | null; day: number }>(
      'SELECT seat_id, user_id, target_id, cancel, day FROM Game_orders WHERE id = ?',
      [posted.orderId],
    );
    expect(row).toEqual({ seat_id: 52401, user_id: U.wolfA, target_id: U.seer, cancel: null, day: 2 });
    expect(await lines(since)).toEqual([
      { room_id: 640, seat_id: 52401, kind: 'order', message: '<b>Kill OrderSeer <i>quietly</i></b>' },
      { room_id: 641, seat_id: 52401, kind: 'order', message: '<b>Kill OrderSeer <i>quietly</i></b>' },
    ]);
    // Your own line marks the room read; the latest order counts for the whole group.
    const [read] = await rootQuery<{ last_read_id: number }>('SELECT last_read_id FROM Chat_reads WHERE user_id = ? AND room_id = 641', [U.wolfA]);
    expect(read?.last_read_id).toBe(posted.messages[1]?.messageId);
    expect((await orderCurrent(as(U.wolfB), GAME)).map((o) => [o.player, o.target])).toEqual([['OrderWolfA', 'OrderSeer']]);
  });

  it('refuses each wrong choice', async () => {
    const tryOrder = (user: number, input: Parameters<typeof orderSubmit>[2]) => orderSubmit(as(user), GAME, input);
    await expect(tryOrder(U.outsider, { action: 'Kill' })).rejects.toEqual(submit('no_seat'));
    await expect(tryOrder(U.dead, { action: 'Haunt' })).rejects.toEqual(submit('dead'));
    await expect(tryOrder(U.wolfA, { action: 'kill', targetId: U.seer })).rejects.toEqual(submit('bad_action'));
    await expect(tryOrder(U.wolfA, { action: '', targetId: U.seer })).rejects.toEqual(submit('bad_action'));
    await expect(tryOrder(U.wolfA, { action: 'Kill', targetId: U.dead })).rejects.toEqual(submit('bad_target'));
    await expect(tryOrder(U.wolfA, { action: 'Kill', targetId: U.outsider })).rejects.toEqual(submit('bad_target'));
    await expect(tryOrder(U.wolfA, { action: 'Kill', daykill: true })).rejects.toEqual(submit('bad_target'));
    await expect(tryOrder(U.medium, { action: 'Raise', daykill: true, targetId: U.dead })).rejects.toEqual(submit('bad_target'));
    await expect(tryOrder(U.wolfA, { action: 'Kill' })).rejects.toEqual(submit('target_required'));
    await expect(tryOrder(U.wolfB, { action: 'Kill', targetId: U.seer, note: 'hi' })).rejects.toEqual(submit('bad_text'));
    await expect(tryOrder(U.wolfA, { action: 'Kill', targetId: U.seer, note: 'x'.repeat(256) })).rejects.toEqual(submit('text_too_long'));
    for (const room of [642, 643, 644, 620, 999999]) {
      await expect(tryOrder(U.wolfA, { action: 'Kill', targetId: U.seer, roomIds: [640, room] })).rejects.toEqual(submit('bad_room'));
    }
    await expect(tryOrder(U.wolfA, { action: 'Kill', cancel: true, roomIds: [] })).resolves.toBeDefined();
    await expect(tryOrder(U.wolfA, { action: 'Watch', cancel: true })).rejects.toEqual(submit('nothing_to_cancel'));
  });

  it("targets today's day kill victim by day, never at night", async () => {
    const posted = await orderSubmit(as(U.medium), GAME, { action: 'Raise', daykill: true });
    const [row] = await rootQuery<{ target_id: number | null; target_daykill: number }>(
      'SELECT target_id, target_daykill FROM Game_orders WHERE id = ?',
      [posted.orderId],
    );
    expect(row).toEqual({ target_id: null, target_daykill: 1 });
    expect((await orderCurrent(as(U.medium), GAME)).map((o) => [o.target, o.daykill])).toEqual([['Day kill victim', true]]);
    await rootQuery("UPDATE Games SET phase = 'night' WHERE id = ?", [GAME]);
    try {
      await expect(orderSubmit(as(U.medium), GAME, { action: 'Raise', daykill: true })).rejects.toEqual(submit('daykill_at_night'));
      expect((await orderTargets(as(U.medium), GAME)).map((t) => t.name)).toEqual(['OrderDead']);
    } finally {
      await rootQuery("UPDATE Games SET phase = 'day' WHERE id = ?", [GAME]);
    }
  });

  it("cancels the seat's order of today, given before you took the seat, repeating its target", async () => {
    const since = await now();
    const posted = await orderSubmit(as(U.second), GAME, { action: 'Protect', cancel: true, roomIds: [645] });
    const [row] = await rootQuery<{ seat_id: number; user_id: number; target_id: number; cancel: number }>(
      'SELECT seat_id, user_id, target_id, cancel FROM Game_orders WHERE id = ?',
      [posted.orderId],
    );
    expect(row).toEqual({ seat_id: 52406, user_id: U.second, target_id: U.wolfA, cancel: 2 });
    expect(await lines(since)).toEqual([{ room_id: 645, seat_id: 52406, kind: 'order', message: '<b>Canceled Protect OrderWolfA</b>' }]);
    expect(await orderCurrent(as(U.second), GAME)).toEqual([]);
    await expect(orderSubmit(as(U.second), GAME, { action: 'Protect', cancel: true })).rejects.toEqual(submit('nothing_to_cancel'));
    expect((await orderHistory(as(U.second), GAME)).map((o) => [o.player, o.cancelled, o.target])).toEqual([
      ['OrderSecond', true, 'OrderWolfA'],
      ['OrderFirst', false, 'OrderWolfA'],
    ]);
  });

  it('orders from the living seat of a person holding two', async () => {
    const since = await now();
    const posted = await orderSubmit(as(U.twice), GAME, { action: 'Guard', targetId: U.wolfA, roomIds: [645] });
    const [row] = await rootQuery<{ seat_id: number }>('SELECT seat_id FROM Game_orders WHERE id = ?', [posted.orderId]);
    expect(row?.seat_id).toBe(52408);
    expect((await lines(since)).map((l) => l.seat_id)).toEqual([52408]);
  });

  it('locks only while alive, refuses orders while locked, and unlocks', async () => {
    expect(await orderSetLock(as(U.seer), GAME, true)).toBe(true);
    expect((await orderView(as(U.seer), GAME)).locked).toBe(true);
    await expect(orderSubmit(as(U.seer), GAME, { action: 'Peek', targetId: U.wolfA })).rejects.toEqual(submit('locked'));
    expect(await orderSetLock(as(U.seer), GAME, false)).toBe(false);
    await expect(orderSetLock(as(U.dead), GAME, true)).rejects.toEqual(refused('order_set_lock', 'dead'));
    expect(await orderSetLock(as(U.dead), GAME, false)).toBe(false);
    expect((await orderSubmit(as(U.seer), GAME, { action: 'Peek', targetId: U.dead })).orderId).toBeGreaterThan(0);
  });
});

describe.runIf(withFixtures)("orders: the moderator's log and setup", () => {
  it('shows every order to the game editors only, by day if asked', async () => {
    const all = await orderLog(as(U.mod), GAME);
    expect(all.length).toBeGreaterThanOrEqual(4);
    const kill = all.find((o) => o.id === 70002);
    expect(kill).toEqual(expect.objectContaining({ seatId: 52401, player: 'OrderWolfA', roleType: 'Wolf', groupName: 'Wolves', target: 'OrderSeer', day: 1 }));
    expect((await orderLog(as(U.mod), GAME, 1)).map((o) => o.id).sort()).toEqual([70002, 70004]);
    for (const user of [U.wolfA, U.outsider, U.chatMod]) {
      await expect(orderLog(as(user), GAME)).rejects.toEqual(refused('order_log', 'not_allowed'));
    }
  });

  it("shows every seat's setup to the editors, by who holds it now", async () => {
    const setup = await orderSetupGet(as(U.mod), GAME);
    expect(setup.map((s) => [s.seatId, s.player])).toEqual([
      [52404, 'OrderDead'],
      [52405, 'OrderMedium'],
      [52406, 'OrderSecond'],
      [52403, 'OrderSeer'],
      [52407, 'OrderTwice'],
      [52408, 'OrderTwice'],
      [52401, 'OrderWolfA'],
      [52402, 'OrderWolfB'],
    ]);
    expect(setup.find((s) => s.seatId === 52401)).toEqual(
      expect.objectContaining({ actions: 'Kill, Watch ,', targetType: 'alive', noteAllowed: true, groupName: 'Wolves', alive: true }),
    );
    await expect(orderSetupGet(as(U.wolfA), GAME)).rejects.toEqual(refused('order_setup_get', 'not_allowed'));
  });

  it('saves the setup of the listed seats, and its text reaches chat escaped', async () => {
    const seat = { seatId: 52402, actions: 'Bite <hard> & fast', targetType: 'all' as const, noteAllowed: true, groupName: '' };
    expect(await orderSetupSet(as(U.mod), GAME, [seat])).toBe(1);
    expect(await orderView(as(U.wolfB), GAME)).toEqual(
      expect.objectContaining({ actions: ['Bite <hard> & fast'], targetType: 'all', noteAllowed: true, groupName: null }),
    );
    const [game] = await rootQuery<{ game_order: string }>('SELECT game_order FROM Games WHERE id = ?', [GAME]);
    expect(game?.game_order).toBe('on');
    const since = await now();
    await orderSubmit(as(U.wolfB), GAME, { action: 'Bite <hard> & fast', targetId: U.dead, roomIds: [641] });
    expect((await lines(since)).map((l) => l.message)).toEqual(['<b>Bite &lt;hard&gt; &amp; fast OrderDead</b>']);
  });

  it('refuses the setup to non-editors, and bad seats or values', async () => {
    const ok = { seatId: 52403, actions: 'Peek', targetType: 'all' as const, noteAllowed: false, groupName: null };
    const setup = (code: string) => refused('order_setup_set', code);
    await expect(orderSetupSet(as(U.seer), GAME, [ok])).rejects.toEqual(setup('not_allowed'));
    await expect(orderSetupSet(as(U.chatMod), GAME, [ok])).rejects.toEqual(setup('not_allowed'));
    await expect(orderSetupSet(as(U.mod), GAME, [{ ...ok, seatId: 52001 }])).rejects.toEqual(setup('bad_seat'));
    await expect(orderSetupSet(as(U.mod), GAME, [ok, ok])).rejects.toEqual(setup('bad_seat'));
    await expect(orderSetupSet(as(U.mod), GAME, [{ ...ok, targetType: 'some' as never }])).rejects.toEqual(setup('bad_setup'));
    await expect(orderSetupSet(as(U.mod), GAME, [{ ...ok, actions: `Peek, ${'x'.repeat(101)}` }])).rejects.toEqual(setup('bad_setup'));
    await expect(orderSetupSet(as(U.mod), GAME, [{ ...ok, groupName: 'g'.repeat(51) }])).rejects.toEqual(setup('bad_setup'));
  });
});
