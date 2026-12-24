// The live layer in the database (sql/procedures/live/, rebuild migration 24):
// every change writes exactly its event in its own transaction (a refusal
// writes none), the outbox is read and trimmed by the right accounts only, and
// what a viewer is sent is what they may see. Test data: game 525, users
// 997-1002, rooms 650-652 (fixtures.sql). Changes test data only.
import { describe, expect, it } from 'vitest';
import { accountFor, type RequestAuth } from '../../src/api/session.ts';
import { chatEdit, chatHide, chatMarkAllRead, chatMarkRead, chatPost, chatReact, chatThreadMarkRead } from '../../src/chat/rules.ts';
import { callProc, ProcRefusal } from '../../src/db/callProc.ts';
import { loadRoutineFiles } from '../../src/db/procedure-files.ts';
import { orderSetLock, orderSetupSet, orderSubmit } from '../../src/orders/rules.ts';
import { PROCEDURES_DIR, rootQuery, useCallProc, withFixtures } from './helpers.ts';

useCallProc();

const U = { mod: 997, wolf: 998, villager: 999, hidden: 1000, outsider: 1001, wolfB: 1002 } as const;
const GAME = 525;
const WOLVES = 650;
const TOWN = 651;
const CLOSED = 652;

const as = (id: number, level: 1 | 2 | 3 = 3): RequestAuth => {
  const user = { id, name: `user ${id}`, level };
  return { user, token: null, account: accountFor(user), ip: null, blocked: false };
};

interface EventRow {
  id: number;
  kind: string;
  game_id: number | null;
  room_id: number | null;
  root_id: number | null;
  message_id: number | null;
  order_id: number | null;
  seat_id: number | null;
  user_id: number | null;
}

async function newest(): Promise<number> {
  const [row] = await rootQuery<{ id: number | null }>('SELECT MAX(id) AS id FROM Live_events');
  return Number(row?.id ?? 0);
}

/** The events written while `change` ran, without their ids. */
async function eventsOf(change: () => Promise<unknown>): Promise<Omit<EventRow, 'id'>[]> {
  const before = await newest();
  await change().catch(() => {});
  const rows = await rootQuery<EventRow>(
    'SELECT id, kind, game_id, room_id, root_id, message_id, order_id, seat_id, user_id FROM Live_events WHERE id > ? ORDER BY id',
    [before],
  );
  return rows.map(({ id: _id, ...rest }) => ({ ...rest }));
}

const ev = (kind: string, fields: Partial<Omit<EventRow, 'id' | 'kind'>> = {}) => ({
  kind,
  game_id: null,
  room_id: null,
  root_id: null,
  message_id: null,
  order_id: null,
  seat_id: null,
  user_id: null,
  ...fields,
});

describe.runIf(withFixtures)('every change writes its event, in its transaction', () => {
  let posted = 0;
  let reply = 0;

  it('chat_post: the message (with its seat); a refused post writes nothing', async () => {
    const events = await eventsOf(async () => {
      posted = await chatPost(as(U.villager), TOWN, 'live hello');
    });
    expect(events).toEqual([ev('message', { game_id: GAME, room_id: TOWN, message_id: posted, seat_id: 52503 })]);
    expect(await eventsOf(() => chatPost(as(U.outsider), TOWN, 'not mine'))).toEqual([]);
    expect(await eventsOf(() => chatPost(as(U.wolf), CLOSED, 'too late'))).toEqual([]);
  });

  it('a thread reply carries its thread', async () => {
    const events = await eventsOf(async () => {
      reply = await chatPost(as(U.villager), TOWN, 'in the thread', { threadRootId: 65101 });
    });
    expect(events).toEqual([ev('message', { game_id: GAME, room_id: TOWN, root_id: 65101, message_id: reply, seat_id: 52503 })]);
  });

  it('chat_edit: an edit; the same text again writes nothing', async () => {
    expect(await eventsOf(() => chatEdit(as(U.villager), posted, 'live hello, edited'))).toEqual([
      ev('edit', { game_id: GAME, room_id: TOWN, message_id: posted }),
    ]);
    expect(await eventsOf(() => chatEdit(as(U.villager), posted, 'live hello, edited'))).toEqual([]);
    expect(await eventsOf(() => chatEdit(as(U.wolf), posted, 'not mine'))).toEqual([]);
  });

  it('chat_react: on and off; a reaction already there writes nothing', async () => {
    const r = ev('reaction', { game_id: GAME, room_id: TOWN, message_id: posted });
    expect(await eventsOf(() => chatReact(as(U.wolf), posted, '👍', true))).toEqual([r]);
    expect(await eventsOf(() => chatReact(as(U.wolf), posted, '👍', true))).toEqual([]);
    expect(await eventsOf(() => chatReact(as(U.wolf), posted, '👍', false))).toEqual([r]);
    expect(await eventsOf(() => chatReact(as(U.hidden), posted, '👍', true))).toEqual([]);
  });

  it('chat_hide: hide and unhide by an editor; again, or by a player, writes nothing', async () => {
    const h = ev('hide', { game_id: GAME, room_id: TOWN, root_id: 65101, message_id: reply });
    expect(await eventsOf(() => chatHide(as(U.mod), reply, true))).toEqual([h]);
    expect(await eventsOf(() => chatHide(as(U.mod), reply, true))).toEqual([]);
    expect(await eventsOf(() => chatHide(as(U.wolf), reply, false))).toEqual([]);
    expect(await eventsOf(() => chatHide(as(U.mod), reply, false))).toEqual([h]);
  });

  it('chat_mark_read: your pointer, once it moves', async () => {
    expect(await eventsOf(() => chatMarkRead(as(U.wolf), TOWN))).toEqual([ev('read', { game_id: GAME, room_id: TOWN, user_id: U.wolf })]);
    expect(await eventsOf(() => chatMarkRead(as(U.wolf), TOWN))).toEqual([]);
  });

  it('chat_thread_mark_read: your thread pointer, once it moves', async () => {
    // The root's author (LiveWolf) joined the thread with the first reply above.
    expect(await eventsOf(() => chatThreadMarkRead(as(U.wolf), 65101))).toEqual([
      ev('thread_read', { game_id: GAME, room_id: TOWN, root_id: 65101, user_id: U.wolf }),
    ]);
    expect(await eventsOf(() => chatThreadMarkRead(as(U.wolf), 65101))).toEqual([]);
  });

  it('chat_mark_all_read: one event for the game when anything moved', async () => {
    await chatPost(as(U.villager), TOWN, 'one more');
    expect(await eventsOf(() => chatMarkAllRead(as(U.wolf), GAME))).toEqual([ev('read', { game_id: GAME, user_id: U.wolf })]);
    expect(await eventsOf(() => chatMarkAllRead(as(U.wolf), GAME))).toEqual([]);
  });

  it("order_submit: each room's line, then the order; a refused order writes nothing", async () => {
    let orderId = 0;
    let lines: { roomId: number; messageId: number }[] = [];
    const events = await eventsOf(async () => {
      const r = await orderSubmit(as(U.wolf), GAME, { action: 'Kill', targetId: U.villager, roomIds: [WOLVES] });
      orderId = r.orderId;
      lines = r.messages;
    });
    expect(lines).toHaveLength(1);
    expect(events).toEqual([
      ev('message', { game_id: GAME, room_id: WOLVES, message_id: lines[0]!.messageId, order_id: orderId, seat_id: 52501 }),
      ev('order', { game_id: GAME, order_id: orderId, seat_id: 52501 }),
    ]);
    expect(await eventsOf(() => orderSubmit(as(U.outsider), GAME, { action: 'Kill', targetId: U.villager }))).toEqual([]);
  });

  it('order_set_lock: once per real change', async () => {
    const l = ev('order_lock', { game_id: GAME, seat_id: 52503 });
    expect(await eventsOf(() => orderSetLock(as(U.villager), GAME, true))).toEqual([l]);
    expect(await eventsOf(() => orderSetLock(as(U.villager), GAME, true))).toEqual([]);
    expect(await eventsOf(() => orderSetLock(as(U.villager), GAME, false))).toEqual([l]);
  });

  it('order_setup_set: one event for the whole game (no seat); refused for a player', async () => {
    const seat = { seatId: 52504, actions: 'Wander', targetType: 'none' as const, noteAllowed: false, groupName: null };
    expect(await eventsOf(() => orderSetupSet(as(U.mod), GAME, [seat]))).toEqual([ev('order', { game_id: GAME })]);
    expect(await eventsOf(() => orderSetupSet(as(U.wolf), GAME, [seat]))).toEqual([]);
  });
});

describe.runIf(withFixtures)('live_message: one message as each viewer sees it', () => {
  const view = async (viewer: number, message: number) => callProc('player', 'live_message', [viewer, message]);

  it('a reader gets the row chat_messages would give; others get nothing', async () => {
    const [row] = await view(U.villager, 65101);
    expect(row).toMatchObject({ id: 65101, message: 'hello town', author_name: 'LiveWolf', sender: 'player', hidden: 0 });
    expect(await view(U.outsider, 65101)).toEqual([]);
    expect(await view(U.villager, 999_999_999)).toEqual([]);
  });

  it("a thread reply comes as chat_thread_messages gives it; the room's other rooms stay closed", async () => {
    expect(await view(U.wolf, 65102)).toMatchObject([{ id: 65102, message: 'a reply' }]);
    const [line] = await rootQuery<{ id: number }>("SELECT id FROM Chat_messages WHERE room_id = ? AND kind = 'order' ORDER BY id DESC LIMIT 1", [WOLVES]);
    expect(await view(U.villager, line!.id)).toEqual([]);
    expect(await view(U.wolfB, line!.id)).toHaveLength(1);
  });

  it('outside your read window: nothing', async () => {
    expect(await view(U.wolf, 65201)).toEqual([]);
    expect(await view(U.mod, 65201)).toHaveLength(1);
  });

  it("a hidden message: its text only for editors", async () => {
    await callProc('player', 'chat_hide', [U.mod, 65102, 1]);
    expect(await view(U.villager, 65102)).toMatchObject([{ id: 65102, hidden: 1, message: null, author_name: null }]);
    expect(await view(U.mod, 65102)).toMatchObject([{ id: 65102, hidden: 1, message: 'a reply' }]);
    await callProc('player', 'chat_hide', [U.mod, 65102, 0]);
  });
});

describe.runIf(withFixtures)('live_order_for: who hears of a seat’s orders', () => {
  const concerns = async (viewer: number, seat: number | null) =>
    Number((await callProc('player', 'live_order_for', [viewer, GAME, seat]))[0]?.concerns);

  it('the seat, its group (any case) and the editors; nobody else', async () => {
    const answers = await Promise.all([U.wolf, U.wolfB, U.mod, U.villager, U.hidden, U.outsider].map((u) => concerns(u, 52501)));
    expect(answers).toEqual([1, 1, 1, 0, 0, 0]);
  });

  it('a seat without a group: only itself and the editors', async () => {
    const answers = await Promise.all([U.villager, U.wolf, U.mod].map((u) => concerns(u, 52503)));
    expect(answers).toEqual([1, 0, 1]);
  });

  it("the game's setup (no seat): every seat holder and the editors", async () => {
    const answers = await Promise.all([U.villager, U.hidden, U.mod, U.outsider].map((u) => concerns(u, null)));
    expect(answers).toEqual([1, 1, 1, 0]);
  });
});

describe.runIf(withFixtures)('live_typing_name: only someone who may post now, never a hidden member', () => {
  const typing = (viewer: number, room: number) => callProc('player', 'live_typing_name', [viewer, room]);

  it("the name the room shows for you, and your colour", async () => {
    expect(await typing(U.villager, TOWN)).toEqual([{ name: 'LiveVillager', color: '#0000aa' }]);
    expect(await typing(U.wolf, WOLVES)).toEqual([{ name: 'Wolf 1', color: '#aa0000' }]);
  });

  it.each([
    ['a hidden member', U.hidden, TOWN, 'hidden_member'],
    ['not in the room', U.outsider, TOWN, 'not_member'],
    ['a villager in the wolves room', U.villager, WOLVES, 'not_member'],
    ['a closed window', U.wolf, CLOSED, 'window_closed'],
  ])('%s: refused', async (_label, viewer, room, code) => {
    await expect(typing(viewer, room)).rejects.toEqual(new ProcRefusal('live_typing_name', code));
  });
});

describe.runIf(withFixtures)('the outbox: read by cassy_live, trimmed by the jobs account', () => {
  it('live_events_after: from an id, in order, at most the limit; NULL gives the newest', async () => {
    const top = await newest();
    const [last] = await callProc('live', 'live_events_after', [null, null]);
    expect(Number(last?.id)).toBe(top);
    const page = await callProc('live', 'live_events_after', [top - 3, 2]);
    expect(page.map((r) => Number(r.id))).toEqual([top - 2, top - 1]);
    expect(await callProc('live', 'live_events_after', [top, null])).toEqual([]);
  });

  it('out_of_range: newer than the newest', async () => {
    await expect(callProc('live', 'live_events_after', [(await newest()) + 5, null])).rejects.toEqual(
      new ProcRefusal('live_events_after', 'out_of_range'),
    );
  });

  it('live_events_trim: older than a day goes, but never the newest; then an old id is out_of_range', async () => {
    const before = await newest();
    const [{ n }] = (await rootQuery<{ n: number }>('SELECT COUNT(*) AS n FROM Live_events')) as [{ n: number }];
    await rootQuery('UPDATE Live_events SET created_at = NOW(3) - INTERVAL 2 DAY WHERE id <= ?', [before]);
    const [r] = await callProc('jobs', 'live_events_trim', []);
    expect(Number(r?.deleted)).toBe(Number(n) - 1);
    const left = await rootQuery<{ id: number }>('SELECT id FROM Live_events');
    expect(left.map((x) => Number(x.id))).toEqual([before]);
    await expect(callProc('live', 'live_events_after', [0, null])).rejects.toEqual(new ProcRefusal('live_events_after', 'out_of_range'));
    expect(await callProc('live', 'live_events_after', [before - 1, null])).toHaveLength(1);
  });
});

describe('cassy_live may run live_events_after and nothing else', () => {
  const { files } = loadRoutineFiles(PROCEDURES_DIR);
  it('live_events_after is granted to cassy_live alone', () => {
    expect(files.find((f) => f.name === 'live_events_after')?.access).toEqual(['live']);
  });
  it('cassy_live is granted nothing else', () => {
    expect(files.filter((f) => f.access.includes('live')).map((f) => f.name)).toEqual(['live_events_after']);
  });
});
