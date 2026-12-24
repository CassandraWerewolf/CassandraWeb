// The chat rules (sql/procedures/chat/, through src/chat/rules.ts): who may
// read a room and through which window, why someone can't post, the members a
// viewer is shown, the messages they read, and posting with post limits.
// Test data: users 306 and 970-983, games 520-523, rooms 620-632 (fixtures.sql).
// The reads run first; the posts at the end change data: test data only.
import { describe, expect, it } from 'vitest';
import { accountFor, type RequestAuth } from '../../src/api/session.ts';
import {
  chatMarkAllRead,
  chatMarkRead,
  chatMembers,
  chatMessages,
  chatPost,
  chatRoom,
  chatRoomList,
  chatThreadMarkRead,
} from '../../src/chat/rules.ts';
import { ProcRefusal } from '../../src/db/callProc.ts';
import { errnoOf, rootQuery, useCallProc, withFixtures } from './helpers.ts';

useCallProc();

const U = {
  mod: 970,
  twinB: 971,
  player: 972,
  raven: 973,
  hidden: 974,
  gone: 975,
  closed: 976,
  twinA: 977,
  outsider: 978,
  subMod: 979,
  first: 980,
  replacement: 981,
  twoSeats: 982,
} as const;

const as = (id: number, level: 1 | 2 | 3 = 3): RequestAuth => {
  const user = { id, name: `user ${id}`, level };
  return { user, token: null, account: accountFor(user), ip: null, blocked: false };
};

const refused = (name: string, code: string) => new ProcRefusal(name, code);
const ids = (rows: { id: number }[]) => rows.map((r) => r.id);

describe.runIf(withFixtures)('chat: the room list and one room (chat_rooms_view)', () => {
  it("lists a player's rooms in running games, sub-threads included, by game then name", async () => {
    const rooms = await chatRoomList(as(U.player));
    expect(rooms.map((r) => r.roomId)).toEqual([621, 625, 622, 623, 629, 620, 628]);
  });

  it("lists every room of a moderator's running game, member or not; not Sign-up or Finished games", async () => {
    const rooms = await chatRoomList(as(U.mod));
    expect(rooms.map((r) => [r.roomId, r.member])).toEqual([
      [621, true],
      [631, false],
      [625, false],
      [624, false],
      [622, true],
      [630, false],
      [623, true],
      [629, true],
      [620, true],
      [632, false],
    ]);
  });

  it("lists a sub-thread's rooms for its own moderator", async () => {
    expect((await chatRoomList(as(U.subMod))).map((r) => r.roomId)).toEqual([628]);
  });

  it('lists nothing for an outsider', async () => {
    expect(await chatRoomList(as(U.outsider))).toEqual([]);
  });

  it('gives each reason not to post, in the order the rules check them', async () => {
    const reason = async (user: number, room: number) => (await chatRoom(as(user), room)).cannotPostReason;
    expect(await reason(U.player, 620)).toBeNull();
    expect(await reason(U.mod, 625)).toBe('not_member');
    expect(await reason(U.player, 621)).toBe('room_locked');
    expect(await reason(U.player, 622)).toBe('you_locked');
    expect(await reason(U.gone, 620)).toBe('you_locked');
    expect(await reason(U.closed, 620)).toBe('window_closed');
    expect(await reason(U.player, 627)).toBe('game_finished');
    expect(await reason(U.player, 626)).toBe('game_not_started');
    expect(await reason(U.mod, 626)).toBeNull();
    expect(await reason(U.player, 628)).toBeNull();
  });

  it('shows the read window: a member through theirs; a non-member moderator and a Finished game, the whole room', async () => {
    expect(await chatRoom(as(U.closed), 620)).toMatchObject({
      member: true,
      readsFrom: '2026-01-02T06:00:00Z',
      readsUntil: '2026-01-05T18:00:00Z',
    });
    expect(await chatRoom(as(U.player), 620)).toMatchObject({ readsFrom: '2026-01-01T06:00:00Z', readsUntil: null });
    expect(await chatRoom(as(U.mod), 625)).toMatchObject({ member: false, readsFrom: null, readsUntil: null });
    expect(await chatRoom(as(U.player), 627)).toMatchObject({ member: true, readsFrom: null, readsUntil: null });
    expect(await chatRoom(as(U.outsider), 627)).toMatchObject({ member: false, readsFrom: null, readsUntil: null });
  });

  it('shows your alias, never the hidden marker, and whether the room uses aliases', async () => {
    expect(await chatRoom(as(U.raven), 620)).toMatchObject({ myAlias: 'Raven', hidden: false, masked: true });
    expect(await chatRoom(as(U.hidden), 620)).toMatchObject({ myAlias: null, hidden: true });
    expect(await chatRoom(as(U.player), 620)).toMatchObject({ myAlias: null, hidden: false });
    expect(await chatRoom(as(U.player), 621)).toMatchObject({ masked: false });
  });

  it("shows the room's post limit, else your own", async () => {
    expect((await chatRoom(as(U.player), 623)).postLimit).toEqual({ scope: 'room', max: 2, remaining: 1 });
    expect((await chatRoom(as(U.raven), 624)).postLimit).toEqual({ scope: 'you', max: 3, remaining: 3 });
    expect((await chatRoom(as(U.mod), 624)).postLimit).toBeNull();
    expect((await chatRoom(as(U.player), 620)).postLimit).toBeNull();
  });

  it("refuses a room you may not read the same way as one that doesn't exist", async () => {
    await expect(chatRoom(as(U.outsider), 620)).rejects.toEqual(refused('chat_rooms_view', 'not_allowed'));
    await expect(chatRoom(as(U.player), 999_999)).rejects.toEqual(refused('chat_rooms_view', 'not_allowed'));
  });
});

describe.runIf(withFixtures)('chat: unread counts and the latest message (chat_rooms_view)', () => {
  it('counts main-flow messages after your read pointer, inside your read window', async () => {
    expect(await chatRoom(as(U.player), 620)).toMatchObject({ lastReadId: 6203, unreadCount: 3, threadUnreadCount: 0 });
    expect(await chatRoom(as(U.mod), 620)).toMatchObject({ lastReadId: 6206, unreadCount: 0 });
    expect(await chatRoom(as(U.raven), 620)).toMatchObject({ lastReadId: null, unreadCount: 6 });
    expect(await chatRoom(as(U.closed), 620)).toMatchObject({ lastReadId: null, unreadCount: 4 });
  });

  it('has no unread counts for someone without a place in the room', async () => {
    expect(await chatRoom(as(U.mod), 625)).toMatchObject({ lastReadId: null, unreadCount: null, threadUnreadCount: null });
  });

  it("leaves thread replies out of the room's count, and counts the threads you're in apart", async () => {
    expect(await chatRoom(as(U.player), 629)).toMatchObject({ unreadCount: 1, threadUnreadCount: 1 });
    expect(await chatRoom(as(U.raven), 629)).toMatchObject({ unreadCount: 2, threadUnreadCount: 0 });
  });

  it('gives the newest main-flow message you may read', async () => {
    expect(await chatRoom(as(U.player), 620)).toMatchObject({ lastMessageId: 6206, lastMessageAt: '2026-01-05T18:00:01Z' });
    expect(await chatRoom(as(U.closed), 620)).toMatchObject({ lastMessageId: 6205 });
    expect(await chatRoom(as(U.player), 629)).toMatchObject({ lastMessageId: 6294 });
    expect(await chatRoom(as(U.mod), 625)).toMatchObject({ lastMessageId: null, lastMessageAt: null });
  });
});

describe.runIf(withFixtures)('chat: the members you are shown (chat_members)', () => {
  it('leaves out hidden members and members who left; no online mark; mine by id', async () => {
    expect(await chatMembers(as(U.player), 620)).toEqual([
      { name: 'ChatClosed', color: '#000000', mine: false, replacing: null },
      { name: 'ChatMod', color: '#000000', mine: false, replacing: null },
      { name: 'ChatPlayer', color: '#112233', mine: true, replacing: null },
      { name: 'Raven', color: '#445566', mine: false, replacing: null },
      { name: 'Twin', color: '#000000', mine: false, replacing: null },
      { name: 'Twin', color: '#000000', mine: false, replacing: null },
    ]);
  });

  it('marks only your own place when another member shares your alias, and lists it first of the look-alikes', async () => {
    for (const viewer of [U.twinA, U.twinB]) {
      const twins = (await chatMembers(as(viewer), 620)).filter((m) => m.name === 'Twin');
      expect(twins.map((m) => m.mine)).toEqual([true, false]);
    }
  });

  it('shows nobody to a member who left the room', async () => {
    expect(await chatMembers(as(U.gone), 620)).toEqual([]);
  });

  it('refuses a room you may not read', async () => {
    await expect(chatMembers(as(U.outsider), 620)).rejects.toEqual(refused('chat_members', 'not_allowed'));
  });
});

describe.runIf(withFixtures)('chat: the messages you read (chat_messages)', () => {
  it('shows names under the room, no name for a hidden member, avatars only under your own name', async () => {
    expect(await chatMessages(as(U.player), 620)).toEqual([
      {
        id: 6201,
        postTime: '2026-01-01T06:00:00Z',
        message: 'first, at the open second',
        sender: 'me',
        authorName: 'ChatPlayer',
        authorColor: '#112233',
        avatar: '972_avatar.png',
      },
      {
        id: 6202,
        postTime: '2026-01-02T06:00:00Z',
        message: "from Raven, at 976's open second",
        sender: 'player',
        authorName: 'Raven',
        authorColor: '#445566',
        avatar: null,
      },
      {
        id: 6203,
        postTime: '2026-01-03T06:00:00Z',
        message: 'from the hidden member',
        sender: 'player',
        authorName: null,
        authorColor: '#778899',
        avatar: null,
      },
      {
        id: 6204,
        postTime: '2026-01-04T06:00:00Z',
        message: 'a notice from Cassandra',
        sender: 'cassandra',
        authorName: 'Cassandra Project',
        authorColor: '#000000',
        avatar: null,
      },
      {
        id: 6205,
        postTime: '2026-01-05T18:00:00Z',
        message: "the moderator, at 976's close second",
        sender: 'player',
        authorName: 'ChatMod',
        authorColor: '#000000',
        avatar: null,
      },
      {
        id: 6206,
        postTime: '2026-01-05T18:00:01Z',
        message: "after 976's window closed",
        sender: 'me',
        authorName: 'ChatPlayer',
        authorColor: '#112233',
        avatar: '972_avatar.png',
      },
    ]);
  });

  it('keeps to your read window, its open and close seconds included', async () => {
    expect(ids(await chatMessages(as(U.closed), 620))).toEqual([6202, 6203, 6204, 6205]);
  });

  it('pages: the newest N, before a message, after a message', async () => {
    expect(ids(await chatMessages(as(U.player), 620, { limit: 2 }))).toEqual([6205, 6206]);
    expect(ids(await chatMessages(as(U.player), 620, { beforeId: 6205, limit: 2 }))).toEqual([6203, 6204]);
    expect(ids(await chatMessages(as(U.player), 620, { afterId: 6204 }))).toEqual([6205, 6206]);
  });

  it('shows the whole room once the game is Finished, to its members and to anyone logged in', async () => {
    expect(ids(await chatMessages(as(U.player), 627))).toEqual([6271, 6272, 6273]);
    expect(ids(await chatMessages(as(U.outsider), 627))).toEqual([6271, 6272, 6273]);
  });

  it('refuses a room you may not read', async () => {
    await expect(chatMessages(as(U.outsider), 620)).rejects.toEqual(refused('chat_messages', 'not_allowed'));
  });
});

describe.runIf(withFixtures)('chat: posting (chat_post)', () => {
  const postRefusal = (code: string) => refused('chat_post', code);
  const remaining = async (room: number, user: number) => {
    const [r] = await rootQuery<{ room_left: number | null; room_lock: string; place_left: number | null }>(
      `SELECT r.remaining_post AS room_left, r.\`lock\` AS room_lock, cu.remaining_post AS place_left
         FROM Chat_rooms r
         LEFT JOIN Chat_users cu ON cu.room_id = r.id
              AND (cu.user_id = ? OR cu.seat_id IN (SELECT p.seat_id FROM Players p WHERE p.user_id = ? AND p.game_id = r.game_id))
        WHERE r.id = ?`,
      [user, user, room],
    );
    return r;
  };

  it('refuses an empty message, a room you may not read, and each reason not to post', async () => {
    await expect(chatPost(as(U.player), 620, '  ')).rejects.toEqual(postRefusal('empty_message'));
    await expect(chatPost(as(U.outsider), 620, 'hi')).rejects.toEqual(postRefusal('not_allowed'));
    await expect(chatPost(as(U.mod), 625, 'hi')).rejects.toEqual(postRefusal('not_member'));
    await expect(chatPost(as(U.player), 621, 'hi')).rejects.toEqual(postRefusal('room_locked'));
    await expect(chatPost(as(U.player), 622, 'hi')).rejects.toEqual(postRefusal('you_locked'));
    await expect(chatPost(as(U.closed), 620, 'hi')).rejects.toEqual(postRefusal('window_closed'));
    await expect(chatPost(as(U.player), 627, 'hi')).rejects.toEqual(postRefusal('game_finished'));
    await expect(chatPost(as(U.player), 626, 'hi')).rejects.toEqual(postRefusal('game_not_started'));
    const [count] = await rootQuery<{ n: number }>('SELECT COUNT(*) AS n FROM Chat_messages WHERE room_id BETWEEN 620 AND 628');
    expect(Number(count?.n)).toBe(9);
  });

  it('posts, and the message reads back as the poster sees it', async () => {
    const id = await chatPost(as(U.player), 628, '<b>hello</b>');
    expect(await chatMessages(as(U.player), 628, { afterId: id - 1 })).toMatchObject([
      { id, message: '<b>hello</b>', sender: 'me', authorName: 'ChatPlayer' },
    ]);
  });

  it("lets the moderator post before the start, and never counts the moderator's posts", async () => {
    await chatPost(as(U.mod), 626, 'welcome');
    await chatPost(as(U.mod), 622, 'one');
    await chatPost(as(U.mod), 622, 'two');
    expect((await remaining(622, U.mod))?.place_left).toBe(1);
  });

  it("counts down a player's own limit", async () => {
    await chatPost(as(U.raven), 624, 'one');
    expect((await remaining(624, U.raven))?.place_left).toBe(2);
  });

  it('of two posts racing for the last one a room allows, posts one and refuses the other', async () => {
    const results = await Promise.allSettled([chatPost(as(U.player), 623, 'me first'), chatPost(as(U.raven), 623, 'no, me')]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    const failed = results.find((r) => r.status === 'rejected');
    expect(failed?.reason).toEqual(postRefusal('room_locked'));
    expect(await remaining(623, U.player)).toMatchObject({ room_left: 0, room_lock: 'On' });
  });
});

describe.runIf(withFixtures)('chat: marking read', () => {
  it('posting marks the room read up to your own message', async () => {
    const id = await chatPost(as(U.player), 628, 'read me');
    expect(await chatRoom(as(U.player), 628)).toMatchObject({ lastReadId: id, unreadCount: 0 });
  });

  it('moves the pointer forward as you read, never back', async () => {
    expect(await chatMarkRead(as(U.player), 620, 6204)).toEqual({ lastReadId: 6204, unreadCount: 2 });
    expect(await chatMarkRead(as(U.player), 620, 6202)).toEqual({ lastReadId: 6204, unreadCount: 2 });
    expect(await chatMarkRead(as(U.player), 620)).toEqual({ lastReadId: 6206, unreadCount: 0 });
  });

  it('stops at the close of your read window', async () => {
    expect(await chatMarkRead(as(U.closed), 620)).toEqual({ lastReadId: 6205, unreadCount: 0 });
  });

  it("changes nothing for someone without a place in the room, and refuses a room you can't read", async () => {
    expect(await chatMarkRead(as(U.mod), 625)).toEqual({ lastReadId: null, unreadCount: null });
    await expect(chatMarkRead(as(U.outsider), 620)).rejects.toEqual(refused('chat_mark_read', 'not_allowed'));
  });

  it("marks a thread read for someone in it; reading a thread doesn't join you", async () => {
    expect(await chatThreadMarkRead(as(U.player), 6291)).toEqual({ lastReadId: 6293, unreadCount: 0 });
    expect(await chatThreadMarkRead(as(U.raven), 6291)).toEqual({ lastReadId: null, unreadCount: null });
    expect(await chatRoom(as(U.player), 629)).toMatchObject({ threadUnreadCount: 0 });
  });

  it('refuses a reply as a thread, and a message in a room you may not read', async () => {
    await expect(chatThreadMarkRead(as(U.player), 6292)).rejects.toEqual(refused('chat_thread_mark_read', 'not_a_thread'));
    await expect(chatThreadMarkRead(as(U.outsider), 6291)).rejects.toEqual(refused('chat_thread_mark_read', 'not_allowed'));
    await expect(chatThreadMarkRead(as(U.player), 999_999)).rejects.toEqual(refused('chat_thread_mark_read', 'not_allowed'));
  });

  it("marks every room of a game read at once, and refuses a game whose chat you can't use", async () => {
    // Raven has places in Town, Room limit, Own limit and Threads; earlier tests' posts
    // may already have marked some read, so count the ones with something unread first.
    const ravenRooms = [620, 623, 624, 629];
    const unread = [];
    for (const room of ravenRooms) {
      if (((await chatRoom(as(U.raven), room)).unreadCount ?? 0) > 0) unread.push(room);
    }
    expect(unread).toContain(620);
    expect(unread).toContain(629);
    expect(await chatMarkAllRead(as(U.raven), 520)).toBe(unread.length);
    for (const room of ravenRooms) {
      expect((await chatRoom(as(U.raven), room)).unreadCount).toBe(0);
    }
    expect(await chatMarkAllRead(as(U.raven), 520)).toBe(0);
    await expect(chatMarkAllRead(as(U.outsider), 520)).rejects.toEqual(refused('chat_mark_all_read', 'not_allowed'));
  });
});

// The database itself keeps threads one level deep and inside one room
// (rebuild migration 21), whatever a procedure does. 1452: a foreign key
// refused the row; 1451: other rows depend on it; 4025: a CHECK rule refused it.
describe.runIf(withFixtures)('chat: the shape the database enforces', () => {
  const insert = (room: number, root: number | null, quote: number | null = null) =>
    rootQuery('INSERT INTO Chat_messages (room_id, user_id, message, thread_root_id, reply_to_id) VALUES (?, 972, ?, ?, ?)', [
      room,
      'refused',
      root,
      quote,
    ]);

  it('refuses a reply to a thread reply (no nested threads)', async () => {
    expect(await errnoOf(insert(629, 6292))).toBe(1452);
  });

  it('refuses a thread reply or a quote across rooms', async () => {
    expect(await errnoOf(insert(620, 6291))).toBe(1452);
    expect(await errnoOf(insert(620, null, 6291))).toBe(1452);
  });

  it('refuses turning a message with replies into a reply', async () => {
    expect(await errnoOf(rootQuery('UPDATE Chat_messages SET thread_root_id = 6294 WHERE id = 6291'))).toBe(1451);
  });

  it('refuses a thread read pointer on a reply, and a hidden message with no time', async () => {
    expect(await errnoOf(rootQuery('INSERT INTO Chat_thread_reads (user_id, root_id, room_id) VALUES (973, 6292, 629)'))).toBe(1452);
    expect(await errnoOf(rootQuery('UPDATE Chat_messages SET hidden_by = 970 WHERE id = 6294'))).toBe(4025);
  });

  it('refuses a read pointer at a message in another room', async () => {
    expect(await errnoOf(rootQuery('INSERT INTO Chat_reads (user_id, room_id, last_read_id) VALUES (977, 620, 6291)'))).toBe(1452);
  });

  it('refuses a place that is both a seat and a person, or neither, and a second place for one seat', async () => {
    const place = (seat: number | null, user: number | null) =>
      rootQuery('INSERT INTO Chat_users (room_id, seat_id, user_id) VALUES (625, ?, ?)', [seat, user]);
    expect(await errnoOf(place(52002, 973))).toBe(4025);
    expect(await errnoOf(place(null, null))).toBe(4025);
    expect(await errnoOf(rootQuery('INSERT INTO Chat_users (room_id, seat_id) VALUES (620, 52001)'))).toBe(1062);
  });

  it("refuses a player whose game isn't their seat's, and a mention of both a seat and a person", async () => {
    expect(await errnoOf(rootQuery('INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (52001, 521, 978, 9)'))).toBe(1452);
    expect(await errnoOf(rootQuery('INSERT INTO Chat_mentions (message_id, seat_id, user_id) VALUES (6201, 52001, 972)'))).toBe(4025);
  });
});

// Seats (rebuild migration 21): a room place belongs to the seat, so the
// replacement has it and the replaced player doesn't; each line keeps the seat
// it came from and the person who typed it.
describe.runIf(withFixtures)('chat: seats and replacements', () => {
  it('gives the place to whoever holds the seat now', async () => {
    expect(await chatRoom(as(U.replacement), 630)).toMatchObject({ member: true, myAlias: null, unreadCount: 2 });
    await expect(chatRoom(as(U.first), 630)).rejects.toEqual(refused('chat_rooms_view', 'not_allowed'));
    expect((await chatRoomList(as(U.replacement))).map((r) => r.roomId)).toEqual([631, 630]);
    expect(await chatRoomList(as(U.first))).toEqual([]);
  });

  it('stamps when someone takes a seat, however the row is written (rebuild migration 22)', async () => {
    await rootQuery('INSERT INTO Seats (id, game_id) VALUES (52099, 520)');
    try {
      await rootQuery('INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (52099, 520, 978, 1)');
      const [row] = await rootQuery<{ seconds: number }>(
        'SELECT TIMESTAMPDIFF(SECOND, started_at, NOW(6)) AS seconds FROM Players WHERE seat_id = 52099',
      );
      expect(Number(row?.seconds)).toBeGreaterThanOrEqual(0);
      expect(Number(row?.seconds)).toBeLessThan(60);
    } finally {
      await rootQuery('DELETE FROM Players WHERE seat_id = 52099');
      await rootQuery('DELETE FROM Seats WHERE id = 52099');
    }
  });

  it('of two seats a person holds in one game (a dead player replacing back in), speaks from the living one', async () => {
    expect(await chatRoom(as(U.twoSeats), 632)).toMatchObject({ member: true, myAlias: 'Live seat' });
  });

  it('names each line after who typed it, or the seat\'s alias where there is one', async () => {
    const plain = await chatMessages(as(U.replacement), 630);
    expect(plain.map((m) => [m.id, m.sender, m.authorName, m.avatar])).toEqual([
      [6301, 'player', 'ChatFirst', '980_avatar.png'],
      [6302, 'me', 'ChatReplacement', null],
    ]);
    const masked = await chatMessages(as(U.replacement), 631);
    expect(masked.map((m) => [m.id, m.sender, m.authorName, m.authorColor, m.avatar])).toEqual([
      [6311, 'player', 'Wolf 1', '#664422', null],
      [6312, 'me', 'Wolf 1', '#664422', null],
    ]);
  });

  it('shows "replacing" under a real name only, never under an alias', async () => {
    expect(await chatMembers(as(U.replacement), 630)).toEqual([
      { name: 'ChatReplacement', color: '#224466', mine: true, replacing: 'ChatFirst' },
    ]);
    expect(await chatMembers(as(U.mod), 631)).toEqual([{ name: 'Wolf 1', color: '#664422', mine: false, replacing: null }]);
  });

  it('records the seat and the typist on a new line, and keeps read pointers per person', async () => {
    const id = await chatPost(as(U.replacement), 631, 'still the wolf');
    const [row] = await rootQuery<{ seat_id: number; user_id: number }>('SELECT seat_id, user_id FROM Chat_messages WHERE id = ?', [id]);
    expect(row).toEqual({ seat_id: 52008, user_id: U.replacement });
    expect(await chatRoom(as(U.replacement), 631)).toMatchObject({ lastReadId: id, unreadCount: 0 });
    const [first] = await rootQuery<{ last_read_id: number }>('SELECT last_read_id FROM Chat_reads WHERE user_id = ? AND room_id = 630', [U.first]);
    expect(first?.last_read_id).toBe(6301);
  });
});
