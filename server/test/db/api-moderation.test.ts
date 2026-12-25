// Moderator tools, part one (step 5.5a) through the real HTTP app, real
// logins and the real procedures, on the test data only (fixtures.sql: users
// 1090-1096, games 600-611, rooms 700-701). BGG is a fake that knows every
// thread except 999999. Each test changes its own game.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameEdit } from 'cassy-shared/api';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = { mod: 1090, comod: 1091, player: 1092, out: 1093, staff: 1094, admin: 1095 } as const;
type Who = keyof typeof U;
const NAMES: Record<number, string> = {
  1090: 'MdMod', 1091: 'MdCoMod', 1092: 'MdPlayer', 1093: 'MdOut', 1094: 'MdStaff', 1095: 'MdAdmin',
};
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };
const MISSING_THREAD = 999999;

const app = buildApp({ logLevel: 'silent', trustProxy: false }, {
  live: null,
  refreshAvatar: async () => ({ result: 'unchanged', file: null }),
  checkThread: async (id) => (id === MISSING_THREAD ? 'missing' : 'found'),
});
const cookies = new Map<Who, string>();
afterAll(() => app.close());

async function call(who: Who, method: 'GET' | 'PUT' | 'POST' | 'DELETE', url: string, payload?: object) {
  return app.inject({
    method,
    url: `/api${url}`,
    headers: { ...(method === 'GET' ? {} : JS), cookie: cookies.get(who)! },
    ...(payload ? { payload } : {}),
  });
}

/** The call answers `status` (and `error`, when given). */
async function expectStatus(res: Awaited<ReturnType<typeof call>>, status: number, error?: string) {
  expect(res.statusCode, res.body).toBe(status);
  if (error) expect(res.json().error).toBe(error);
}

async function game(id: number) {
  const [row] = await rootQuery<Record<string, unknown>>(
    `SELECT id, number, title, status, thread_id, description, swf, start_date, end_date, aprox_length, max_players, complex,
            deadline_speed, lynch_time, na_deadline, day_length, night_length, winner, phase, day, alias_display,
            vote_by_alias, phys_by_alias, missing_hr, dawn_chat_reset, auto_vt, allow_nightfall, allow_nolynch, full_since,
            parent_game_id
       FROM Games WHERE id = ?`,
    [id],
  );
  return row!;
}

const moderators = async (id: number) =>
  (await rootQuery<{ user_id: number; comment: string | null }>('SELECT user_id, comment FROM Moderators WHERE game_id = ? ORDER BY user_id', [id]));
const actions = async (id: number) =>
  (await rootQuery<{ kind: string; requested_by: number | null }>('SELECT kind, requested_by FROM Bgg_actions WHERE game_id = ? ORDER BY id', [id]));
const events = async (id: number) =>
  Number((await rootQuery<{ n: number }>("SELECT COUNT(*) AS n FROM Live_events WHERE kind = 'game' AND game_id = ?", [id]))[0]!.n);

const NEW_GAME = {
  title: '  Md new game  ',
  threadId: 1690,
  description: 'Come <b>play</b> <script>alert(1)</script><a href="https://example.com/">rules</a>',
  startsWhenFull: false,
  start: '2027-01-05T00:00:00Z',
  approxLength: 14,
  maxPlayers: 15,
  complexity: 'High',
  deadlines: { speed: 'Standard', dusk: '18:00', dawn: '09:30' },
};

describe.runIf(withFixtures)('the 5.5a moderator tools', () => {
  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 1090 AND 1096', [php.bcrypt_y.hash]);
    for (const who of Object.keys(U) as Who[]) {
      const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: NAMES[U[who]], password: PW, remember: false } });
      expect(res.statusCode, `login ${who}`).toBe(200);
      const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
      cookies.set(who, `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`);
    }
  });

  describe('a new game', () => {
    it('any player creates one in Sign-up, moderates it, and its player-list post waits for the jobs service', async () => {
      const res = await call('out', 'POST', '/games', NEW_GAME);
      await expectStatus(res, 200);
      const id = res.json().id as number;
      const g = await game(id);
      expect(g).toMatchObject({
        title: 'Md new game', status: 'Sign-up', thread_id: 1690, swf: 'No', aprox_length: 14, max_players: 15, complex: 'High',
        deadline_speed: 'Standard', lynch_time: '18:00:00', na_deadline: '09:30:00', day_length: null, night_length: null,
      });
      expect(String(g.start_date)).toMatch(/^2027-01-04 18:00:00/);
      expect(g.description).not.toMatch(/script|alert/);
      expect(g.description).toContain('<a href="https://example.com/"');
      expect(await moderators(id)).toEqual([{ user_id: U.out, comment: null }]);
      expect(await actions(id)).toEqual([{ kind: 'player_list', requested_by: U.out }]);
      expect(await events(id)).toBe(1);
    });

    it('starting when full starts today; a Fast game keeps its lengths only', async () => {
      const res = await call('out', 'POST', '/games', {
        ...NEW_GAME, threadId: 1691, startsWhenFull: true, start: null, deadlines: { speed: 'Fast', dayMinutes: 720, nightMinutes: 90 },
      });
      await expectStatus(res, 200);
      const g = await game(res.json().id);
      const { today } = (await rootQuery<{ today: string }>("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today"))[0]!;
      expect(String(g.start_date)).toMatch(new RegExp(`^${today} 00:00:00`));
      expect(g).toMatchObject({ swf: 'Yes', deadline_speed: 'Fast', lynch_time: null, na_deadline: null, day_length: '12:00:00', night_length: '01:30:00' });
    });

    it('a thread another game uses is refused, and nothing is written', async () => {
      const before = Number((await rootQuery<{ n: number }>('SELECT COUNT(*) AS n FROM Bgg_actions'))[0]!.n);
      await expectStatus(await call('out', 'POST', '/games', { ...NEW_GAME, threadId: 1601 }), 409, 'thread_in_use');
      expect(Number((await rootQuery<{ n: number }>('SELECT COUNT(*) AS n FROM Bgg_actions'))[0]!.n)).toBe(before);
      expect(await rootQuery("SELECT id FROM Games WHERE title = 'Md new game' AND thread_id = 1601")).toEqual([]);
    });

    it('a thread BGG doesn\'t have is refused before the database is asked', async () => {
      await expectStatus(await call('out', 'POST', '/games', { ...NEW_GAME, threadId: MISSING_THREAD }), 400, 'bad_thread');
    });

    it('a Scheduled game has no thread and no BGG post', async () => {
      const res = await call('player', 'POST', '/games/scheduled', { title: 'Md later', start: '2027-06-01T23:00:00Z', description: null, approxLength: null });
      await expectStatus(res, 200);
      const id = res.json().id as number;
      expect(await game(id)).toMatchObject({ status: 'Scheduled', thread_id: null, title: 'Md later' });
      expect(await moderators(id)).toEqual([{ user_id: U.player, comment: null }]);
      expect(await actions(id)).toEqual([]);
    });
  });

  describe('Scheduled games', () => {
    const SCHEDULE = { title: 'Md moved', start: '2027-04-01T23:00:00Z', description: 'Soon', approxLength: 10 };

    it('an editor changes one; others may not; a game in Sign-up is not Scheduled', async () => {
      await expectStatus(await call('out', 'PUT', '/games/600/schedule', SCHEDULE), 403, 'not_editor');
      await expectStatus(await call('comod', 'PUT', '/games/600/schedule', SCHEDULE), 200);
      expect(await game(600)).toMatchObject({ title: 'Md moved', description: 'Soon', aprox_length: 10 });
      await expectStatus(await call('mod', 'PUT', '/games/601/schedule', SCHEDULE), 409, 'not_scheduled');
    });

    it('a moderator opens sign-ups: co-moderators stay (REPLACE INTO dropped them), the player-list post waits', async () => {
      const open = { ...NEW_GAME, threadId: 1610, title: 'Md opened' };
      await expectStatus(await call('admin', 'POST', '/games/610/signup-open', open), 403, 'moderators_only');
      await expectStatus(await call('comod', 'POST', '/games/610/signup-open', open), 200);
      expect(await game(610)).toMatchObject({ status: 'Sign-up', thread_id: 1610, title: 'Md opened', max_players: 15 });
      expect((await moderators(610)).map((m) => m.user_id)).toEqual([U.mod, U.comod]);
      expect(await actions(610)).toEqual([{ kind: 'player_list', requested_by: U.comod }]);
      await expectStatus(await call('comod', 'POST', '/games/610/signup-open', open), 409, 'not_scheduled');
    });
  });

  describe('cancel and delete', () => {
    it('cancel: moderators only; once; the "canceled" edit waits for the jobs service', async () => {
      await expectStatus(await call('out', 'POST', '/games/606/cancel'), 403, 'not_allowed');
      const res = await call('mod', 'POST', '/games/606/cancel');
      await expectStatus(res, 200);
      expect(res.json()).toEqual({ canceled: true });
      expect((await call('mod', 'POST', '/games/606/cancel')).json()).toEqual({ canceled: false });
      expect(await actions(606)).toEqual([{ kind: 'game_canceled', requested_by: U.mod }]);
      expect(await game(606)).toMatchObject({ status: 'Canceled' });
    });

    it('a canceled game can no longer be changed or opened for editing', async () => {
      await expectStatus(await call('mod', 'PUT', '/games/605/details', { title: 'x' }), 409, 'game_canceled');
      await expectStatus(await call('mod', 'GET', '/games/605/edit'), 409, 'game_canceled');
    });

    it('delete: before the game starts, with what BGG was to be told', async () => {
      await expectStatus(await call('out', 'DELETE', '/games/607'), 403, 'not_allowed');
      await expectStatus(await call('mod', 'DELETE', '/games/602'), 409, 'game_started');
      const res = await call('mod', 'DELETE', '/games/607');
      await expectStatus(res, 200);
      expect(res.json()).toEqual({ deleted: 1 });
      expect(await rootQuery('SELECT id FROM Bgg_actions WHERE game_id = 607')).toEqual([]);
    });
  });

  describe('details', () => {
    it('title, description and complexity; the complexity carries down to sub-threads', async () => {
      await expectStatus(await call('mod', 'PUT', '/games/602/details', { title: ' Md renamed ', description: '<i>x</i><img src=x onerror=alert(1)>', complexity: 'Extreme' }), 200);
      const g = await game(602);
      expect(g.title).toBe('Md renamed');
      expect(g.description).not.toMatch(/onerror|img/);
      expect(g.complex).toBe('Extreme');
      expect((await game(603)).complex).toBe('Extreme');
    });

    it('a new player limit in Sign-up: full_since and one waiting player-list edit, however many changes', async () => {
      await expectStatus(await call('mod', 'PUT', '/games/601/details', { maxPlayers: 1 }), 200);
      expect((await game(601)).full_since).not.toBeNull();
      await expectStatus(await call('mod', 'PUT', '/games/601/details', { maxPlayers: 2 }), 200);
      expect((await game(601)).full_since).toBeNull();
      expect(await actions(601)).toEqual([{ kind: 'player_list', requested_by: U.mod }]);
    });

    it('a thread in use is refused; a description of null clears it', async () => {
      await expectStatus(await call('mod', 'PUT', '/games/602/details', { threadId: 1604 }), 409, 'thread_in_use');
      await expectStatus(await call('mod', 'PUT', '/games/602/details', { threadId: 1652, description: null }), 200);
      expect(await game(602)).toMatchObject({ thread_id: 1652, description: null });
    });

    it('who may: moderators; staff on a Finished game only; nobody else', async () => {
      await expectStatus(await call('out', 'PUT', '/games/601/details', { title: 'x' }), 403, 'not_editor');
      await expectStatus(await call('player', 'PUT', '/games/601/details', { title: 'x' }), 403, 'not_editor');
      await expectStatus(await call('staff', 'PUT', '/games/602/details', { title: 'x' }), 403, 'not_editor');
      await expectStatus(await call('staff', 'PUT', '/games/604/details', { title: 'Md finished, fixed' }), 200);
      await expectStatus(await call('admin', 'PUT', '/games/604/details', { title: 'Md finished, fixed again' }), 200);
      await expectStatus(await call('mod', 'PUT', '/games/9999999/details', { title: 'x' }), 404, 'game_not_found');
    });
  });

  it('dates and deadlines', async () => {
    await expectStatus(await call('mod', 'PUT', '/games/611/dates', { start: '2027-07-04T23:00:00Z', end: null, startsWhenFull: true }), 200);
    const g = await game(611);
    expect(String(g.start_date)).toMatch(/^2027-07-04 18:00:00/);
    expect(g.swf).toBe('Yes');
    await expectStatus(await call('mod', 'PUT', '/games/611/deadlines', { speed: 'Fast', dayMinutes: 600, nightMinutes: 120 }), 200);
    expect(await game(611)).toMatchObject({ deadline_speed: 'Fast', lynch_time: null, day_length: '10:00:00', night_length: '02:00:00' });
    await expectStatus(await call('mod', 'PUT', '/games/611/deadlines', { speed: 'Standard', dusk: '20:00', dawn: null }), 200);
    expect(await game(611)).toMatchObject({ deadline_speed: 'Standard', lynch_time: '20:00:00', na_deadline: null, day_length: null });
  });

  describe('status and phase', () => {
    it('Sign-up to In Progress numbers the game and stamps its start', async () => {
      await expectStatus(await call('mod', 'PUT', '/games/611/status', { status: 'In Progress', phase: 'night', day: 0 }), 200);
      const { top } = (await rootQuery<{ top: number }>('SELECT MAX(number) AS top FROM Games WHERE id <> 611'))[0]!;
      const g = await game(611);
      expect(g.status).toBe('In Progress');
      expect(g.number).toBe(Number(top) + 1);
    });

    it('finishing stamps the end and drops queued physics; reopening keeps the number and clears the end', async () => {
      await expectStatus(await call('mod', 'PUT', '/games/609/status', { status: 'Finished', phase: 'day', day: 6 }), 200);
      expect((await game(609)).end_date).not.toBeNull();
      expect(await rootQuery('SELECT id FROM Physics_processing WHERE game_id = 609')).toEqual([]);
      await expectStatus(await call('mod', 'PUT', '/games/609/status', { status: 'In Progress', phase: 'day', day: 6 }), 200);
      expect(await game(609)).toMatchObject({ status: 'In Progress', number: 9609, end_date: null });
    });

    it('a new phase is logged, and dawn resets the chat (not Secure rooms); the same phase logs nothing', async () => {
      await expectStatus(await call('mod', 'PUT', '/games/602/status', { status: 'In Progress', phase: 'day', day: 2 }), 200);
      expect(await rootQuery('SELECT phase, day FROM Game_day_log WHERE game_id = 602')).toEqual([{ phase: 'day', day: 2 }]);
      expect(await rootQuery('SELECT id, `lock`, remaining_post FROM Chat_rooms WHERE game_id = 602 ORDER BY id')).toEqual([
        { id: 700, lock: 'Off', remaining_post: 5 },
        { id: 701, lock: 'Secure', remaining_post: 0 },
      ]);
      await expectStatus(await call('mod', 'PUT', '/games/602/status', { status: 'In Progress', phase: 'day', day: 2 }), 200);
      expect(await rootQuery('SELECT id FROM Game_day_log WHERE game_id = 602')).toHaveLength(1);
    });

    it('other moves and sub-threads are refused', async () => {
      await expectStatus(await call('mod', 'PUT', '/games/601/status', { status: 'Finished', phase: 'night', day: 0 }), 409, 'bad_status_move');
      await expectStatus(await call('mod', 'PUT', '/games/604/status', { status: 'Sign-up', phase: 'day', day: 5 }), 409, 'bad_status_move');
      await expectStatus(await call('mod', 'PUT', '/games/603/status', { status: 'In Progress', phase: 'day', day: 1 }), 409, 'not_for_subthread');
    });

    it('closing an abandoned game: level 1 only, In Progress only, nothing else changes', async () => {
      await expectStatus(await call('staff', 'POST', '/games/608/close'), 403);
      await expectStatus(await call('admin', 'POST', '/games/601/close'), 409, 'not_in_progress');
      await expectStatus(await call('admin', 'POST', '/games/608/close'), 200);
      expect(await game(608)).toMatchObject({ status: 'Finished', phase: 'day', day: 4, winner: '' });
    });
  });

  it('the winner', async () => {
    await expectStatus(await call('mod', 'PUT', '/games/604/winner', { winner: 'Good' }), 200);
    expect((await game(604)).winner).toBe('Good');
    await expectStatus(await call('mod', 'PUT', '/games/604/winner', { winner: null }), 200);
    expect((await game(604)).winner).toBe('');
  });

  it('moderators: the whole list; those who stay keep their comment; unknown players refused', async () => {
    await expectStatus(await call('mod', 'PUT', '/games/601/moderators', { userIds: [U.mod, U.out, U.out] }), 200);
    expect(await moderators(601)).toEqual([{ user_id: U.mod, comment: 'kept' }, { user_id: U.out, comment: null }]);
    await expectStatus(await call('mod', 'PUT', '/games/601/moderators', { userIds: [U.mod, 99999999] }), 400, 'bad_user');
    expect((await moderators(601)).map((m) => m.user_id)).toEqual([U.mod, U.out]);
  });

  it('sub-threads: added with the moderators and complexity, removed with everything; only the game\'s own', async () => {
    const res = await call('mod', 'POST', '/games/602/subthreads', { threadId: 1620 });
    await expectStatus(res, 200);
    const sub = res.json().id as number;
    expect(await game(sub)).toMatchObject({ status: 'Sub-Thread', title: 'Sub-Thread', parent_game_id: 602, thread_id: 1620, complex: (await game(602)).complex });
    expect((await moderators(sub)).map((m) => m.user_id)).toEqual([U.mod]);
    await expectStatus(await call('mod', 'POST', '/games/603/subthreads', { threadId: 1621 }), 409, 'not_for_subthread');
    await expectStatus(await call('mod', 'POST', '/games/602/subthreads', { threadId: 1601 }), 409, 'thread_in_use');
    await expectStatus(await call('mod', 'DELETE', '/games/602/subthreads/604'), 404, 'subthread_not_found');
    await expectStatus(await call('mod', 'DELETE', `/games/602/subthreads/${sub}`), 200);
    expect(await rootQuery('SELECT id FROM Games WHERE id = ?', [sub])).toEqual([]);
  });

  it('settings: set as given (no toggles), 0 hours off', async () => {
    const s = { aliasDisplay: 'Private', voteByAlias: true, physByAlias: false, missingHours: 24, dawnChatReset: false };
    await expectStatus(await call('mod', 'PUT', '/games/611/settings', s), 200);
    await expectStatus(await call('mod', 'PUT', '/games/611/settings', s), 200);
    expect(await game(611)).toMatchObject({ alias_display: 'Private', vote_by_alias: 'Yes', phys_by_alias: 'No', missing_hr: 24, dawn_chat_reset: 'No' });
    await expectStatus(await call('mod', 'PUT', '/games/611/settings', { ...s, missingHours: null }), 200);
    expect((await game(611)).missing_hr).toBeNull();
  });

  it('the vote counter: moderators only; the rules post when it changes and is on', async () => {
    const on = { mode: 'lhv', nightfall: true, noKill: false };
    await expectStatus(await call('admin', 'PUT', '/games/604/vote-counter', on), 403, 'moderators_only');
    await expectStatus(await call('mod', 'PUT', '/games/602/vote-counter', on), 200);
    await expectStatus(await call('mod', 'PUT', '/games/602/vote-counter', on), 200);
    expect(await game(602)).toMatchObject({ auto_vt: 'lhv', allow_nightfall: 'Yes', allow_nolynch: 'No' });
    await expectStatus(await call('mod', 'PUT', '/games/602/vote-counter', { mode: 'No', nightfall: true, noKill: false }), 200);
    expect((await actions(602)).filter((a) => a.kind === 'vote_counter_rules')).toHaveLength(1);
  });

  it('the vote tally recount: the game\'s own moderators, In Progress with the counter on, one a minute', async () => {
    const recount = (who: Who, id: number) => call(who, 'POST', `/games/${id}/vote-counter/recount`, {});
    const state = async (id: number) =>
      (await rootQuery<{ updated_tally: number; posts_collected_at: Date | null; recent: number }>(
        `SELECT updated_tally, posts_collected_at, tally_recount_at > NOW() - INTERVAL 1 MINUTE AS recent FROM Games WHERE id = ?`,
        [id],
      ))[0]!;
    const before = await events(2950);
    for (const who of ['player', 'out', 'staff', 'admin'] as const) {
      await expectStatus(await recount(who, 2950), 403, 'moderators_only');
    }
    expect(await state(2950)).toMatchObject({ updated_tally: 0, recent: null });
    await expectStatus(await recount('mod', 601), 409, 'not_in_progress');
    await expectStatus(await recount('mod', 604), 409, 'not_in_progress');
    await expectStatus(await recount('mod', 605), 409, 'game_canceled');
    await expectStatus(await recount('mod', 2951), 409, 'vote_counter_off');
    await expectStatus(await recount('mod', 999999), 404, 'game_not_found');
    expect(await events(2950)).toBe(before);

    // The flag and "collect now", as the old page set them, and the time of the ask.
    await expectStatus(await recount('mod', 2950), 200);
    expect(await state(2950)).toEqual({ updated_tally: 1, posts_collected_at: null, recent: 1 });
    expect(await events(2950)).toBe(before + 1);
    // One a minute per game: the co-moderator too.
    await expectStatus(await recount('comod', 2950), 409, 'recount_wait');
    await rootQuery('UPDATE Games SET tally_recount_at = NOW() - INTERVAL 61 SECOND, updated_tally = 0 WHERE id = 2950');
    await expectStatus(await recount('comod', 2950), 200);
    expect(await state(2950)).toMatchObject({ updated_tally: 1, recent: 1 });
  });

  it('the edit forms\' data: editors only', async () => {
    await expectStatus(await call('out', 'GET', '/games/600/edit'), 403, 'not_editor');
    const res = await call('comod', 'GET', '/games/600/edit');
    await expectStatus(res, 200);
    const e = res.json() as GameEdit;
    expect(e).toMatchObject({ id: 600, status: 'Scheduled', threadId: null, speed: 'Standard', you: { isModerator: true, canClose: false } });
    expect(e.moderators.map((m) => m.name)).toEqual(['MdCoMod', 'MdMod']);
    const staff = (await call('staff', 'GET', '/games/604/edit')).json() as GameEdit;
    expect(staff.you).toEqual({ isModerator: false, canClose: false });
  });

  it('every change writes its live event; a refusal writes none', async () => {
    const before = await events(611);
    await call('out', 'PUT', '/games/611/winner', { winner: 'Evil' });
    expect(await events(611)).toBe(before);
    await call('mod', 'PUT', '/games/611/winner', { winner: 'Evil' });
    expect(await events(611)).toBe(before + 1);
  });
});
