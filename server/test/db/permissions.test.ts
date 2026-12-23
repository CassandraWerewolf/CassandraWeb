// The permission rules (sql/procedures/perm, ported from
// werewolf/php/permissions.php) as a matrix: every rule, for every kind of
// viewer and every game state, on the test data only (users 950-960, games
// 500-505, fixtures.sql). The expected answers are worked out from the PHP.
import { describe, expect, it } from 'vitest';
import type { RequestAuth } from '../../src/api/session.ts';
import { accountFor } from '../../src/api/session.ts';
import { callProc } from '../../src/db/callProc.ts';
import {
  gameAccess,
  PermissionDenied,
  requireEditableReference,
  requireGameChat,
  requireGameEditor,
  requireRecordInGame,
} from '../../src/permissions.ts';
import { useCallProc, withFixtures } from './helpers.ts';

useCallProc();

const V = {
  loggedOut: null,
  admin: 950,
  staff: 951,
  outsider: 952,
  moderator: 953,
  player: 954,
  replaced: 955,
  replacedReplacement: 956,
  replacement: 957,
  roomMember: 958,
  blockedModerator: 959,
  subThreadModerator: 960,
} as const;
type Viewer = keyof typeof V;
const VIEWERS = Object.keys(V) as Viewer[];

const GAMES = [500, 501, 502, 503, 504, 505] as const;
const ALL = [...GAMES];
const ROOMS = [600, 601, 602, 603, 604] as const;

const STATUS: Record<number, string> = {
  500: 'Sign-up',
  501: 'In Progress',
  502: 'Finished',
  503: 'Canceled',
  504: 'In Progress', // a sub-thread of 501
  505: 'Finished', // a sub-thread of 502
};

/** For each rule, the games (or rooms) where each viewer gets "yes"; everyone else gets "no". */
const EXPECTED: Record<'can_edit' | 'can_close' | 'is_participant' | 'is_current_player' | 'can_use_chat' | 'can_read', Partial<Record<Viewer, number[]>>> = {
  // A moderator of this very game, or level 1-2 once Finished; never Canceled.
  can_edit: { admin: [502, 505], staff: [502, 505], moderator: [500, 501, 502], subThreadModerator: [504] },
  // Level 1, and the game itself In Progress (not its sub-thread row).
  can_close: { admin: [501] },
  // Moderators and every kind of seat, a sub-thread counting its parent's.
  is_participant: {
    moderator: ALL,
    player: ALL,
    replaced: ALL,
    replacedReplacement: ALL,
    replacement: ALL,
    subThreadModerator: [504],
  },
  // A seat in this very game now: the player and the latest replacement.
  is_current_player: { player: [500, 501, 502, 503], replacement: [500, 501, 502, 503] },
  // Participants; anyone logged in once Finished.
  can_use_chat: {
    admin: [502, 505],
    staff: [502, 505],
    outsider: [502, 505],
    roomMember: [502, 505],
    moderator: ALL,
    player: ALL,
    replaced: ALL,
    replacedReplacement: ALL,
    replacement: ALL,
    subThreadModerator: [502, 504, 505],
  },
  // Rooms: members, the game's editors, anyone logged in once Finished.
  can_read: {
    admin: [601],
    staff: [601],
    outsider: [601],
    moderator: [600, 601, 604],
    player: [601],
    replaced: [601],
    replacedReplacement: [601],
    replacement: [601],
    roomMember: [600, 601, 602, 603],
    subThreadModerator: [601, 602],
  },
};

const yes = (rule: keyof typeof EXPECTED, viewer: Viewer, id: number) => (EXPECTED[rule][viewer] ?? []).includes(id);

describe.runIf(withFixtures)('the permission matrix', () => {
  describe.each(VIEWERS)('%s', (viewer) => {
    it.each(GAMES)('game %i', async (game) => {
      const rows = await callProc('player', 'perm_game', [V[viewer], game]);
      expect(rows).toEqual([
        {
          game_id: game,
          status: STATUS[game],
          can_edit: Number(yes('can_edit', viewer, game)),
          can_close: Number(yes('can_close', viewer, game)),
          is_participant: Number(yes('is_participant', viewer, game)),
          is_current_player: Number(yes('is_current_player', viewer, game)),
          can_use_chat: Number(yes('can_use_chat', viewer, game)),
        },
      ]);
    });

    it.each(ROOMS)('chat room %i', async (room) => {
      const [row] = await callProc('player', 'perm_chat_room', [V[viewer], room]);
      expect(row).toMatchObject({ can_read: Number(yes('can_read', viewer, room)) });
    });
  });

  it('knows no game or room that does not exist', async () => {
    expect(await callProc('player', 'perm_game', [V.admin, 999_999])).toEqual([]);
    expect(await callProc('player', 'perm_chat_room', [V.admin, 999_999])).toEqual([{ game_id: 0, can_read: 0 }]);
  });

  it.each([
    ['Locations', 610],
    ['Item_templates', 611],
    ['Exits', 612],
    ['Items', 613],
    ['Chat_rooms', 600],
  ])('finds the game of a record in %s', async (table, id) => {
    expect(await callProc('player', 'perm_record', [V.moderator, table, id])).toEqual([{ game_id: 501, can_edit: 1 }]);
    expect(await callProc('player', 'perm_record', [V.outsider, table, id])).toEqual([{ game_id: 501, can_edit: 0 }]);
  });

  it.each([
    ['another table', 'Games', 501],
    ['a table name in other case', 'locations', 610],
    ['no such record', 'Locations', 999_999],
  ])('gives no game for %s', async (_label, table, id) => {
    expect(await callProc('player', 'perm_record', [V.moderator, table, id])).toEqual([{ game_id: 0, can_edit: 0 }]);
  });
});

describe.runIf(withFixtures)('the guards endpoints use (src/permissions.ts)', () => {
  const as = (viewer: Viewer, level: 1 | 2 | 3 = 3): RequestAuth => {
    const id = V[viewer];
    const user = id === null ? null : { id, name: viewer, level };
    return { user, token: null, account: accountFor(user), ip: null, blocked: false };
  };
  const denied = (p: Promise<unknown>, message: RegExp) => expect(p).rejects.toThrow(new RegExp(message.source));

  it('asks nothing for a logged-out visitor: no access', async () => {
    expect(await gameAccess(as('loggedOut'), 502)).toMatchObject({ status: null, canEdit: false, canUseChat: false });
  });

  it('requireGameEditor: zero-padded ids are fine; anything else, or not a moderator, is refused', async () => {
    expect(await requireGameEditor(as('moderator'), '0501')).toBe(501);
    expect(await requireGameEditor(as('admin', 1), 502)).toBe(502);
    await denied(requireGameEditor(as('moderator'), '501x'), /You must be a moderator of this game to do that\./);
    await denied(requireGameEditor(as('outsider'), '501'), /moderator of this game/);
    await expect(requireGameEditor(as('outsider'), '501')).rejects.toBeInstanceOf(PermissionDenied);
  });

  it('requireRecordInGame: the record must belong to that game', async () => {
    await requireRecordInGame(as('moderator'), 'Locations', '610', '501');
    await denied(requireRecordInGame(as('moderator'), 'Locations', '610', '502'), /That doesn't belong to this game\./);
    await denied(requireRecordInGame(as('moderator'), 'Locations', '610', ''), /belong to this game/);
  });

  it('requireEditableReference: empty is fine; else a game the user may edit', async () => {
    await requireEditableReference(as('moderator'), 'Chat_rooms', '');
    await requireEditableReference(as('moderator'), 'Chat_rooms', null);
    await requireEditableReference(as('moderator'), 'Chat_rooms', '600');
    await requireEditableReference(as('subThreadModerator'), 'Games', 504);
    await denied(requireEditableReference(as('subThreadModerator'), 'Chat_rooms', 600), /That doesn't belong to a game you moderate\./);
  });

  it("requireGameChat: the game's participants, or anyone once Finished", async () => {
    expect(await requireGameChat(as('roomMember'), 502)).toBe(502);
    expect(await requireGameChat(as('player'), 501)).toBe(501);
    await denied(requireGameChat(as('roomMember'), 501), /until the game is finished/);
  });
});
