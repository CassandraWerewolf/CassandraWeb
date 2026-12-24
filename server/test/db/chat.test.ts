// The chat rules (sql/procedures/chat/, through src/chat/rules.ts): who may
// read a room and through which window, why someone can't post, the members a
// viewer is shown, the messages they read, and posting with post limits.
// Test data: users 306 and 970-979, games 520-523, rooms 620-628 (fixtures.sql).
// The reads run first; the posts at the end change data: test data only.
import { describe, expect, it } from 'vitest';
import { accountFor, type RequestAuth } from '../../src/api/session.ts';
import { chatMembers, chatMessages, chatPost, chatRoom, chatRoomList } from '../../src/chat/rules.ts';
import { ProcRefusal } from '../../src/db/callProc.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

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
    expect(rooms.map((r) => r.roomId)).toEqual([621, 625, 622, 623, 620, 628]);
  });

  it("lists every room of a moderator's running game, member or not; not Sign-up or Finished games", async () => {
    const rooms = await chatRoomList(as(U.mod));
    expect(rooms.map((r) => [r.roomId, r.member])).toEqual([
      [621, true],
      [625, false],
      [624, false],
      [622, true],
      [623, true],
      [620, true],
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

describe.runIf(withFixtures)('chat: the members you are shown (chat_members)', () => {
  it('leaves out hidden members and members who left; no online mark; mine by id', async () => {
    expect(await chatMembers(as(U.player), 620)).toEqual([
      { name: 'ChatClosed', color: '#000000', mine: false },
      { name: 'ChatMod', color: '#000000', mine: false },
      { name: 'ChatPlayer', color: '#112233', mine: true },
      { name: 'Raven', color: '#445566', mine: false },
      { name: 'Twin', color: '#000000', mine: false },
      { name: 'Twin', color: '#000000', mine: false },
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
         FROM Chat_rooms r LEFT JOIN Chat_users cu ON cu.room_id = r.id AND cu.user_id = ? WHERE r.id = ?`,
      [user, room],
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
