// Moderator tools, part two (step 5.5b) through the real HTTP app, real
// logins and the real procedures, on the test data only (fixtures.sql: users
// 1097-1106, games 612-619, room 710). BGG is a fake: "nobody" isn't a user,
// "bggdown" can't be asked, and any other name is found, spelled as BGG has it
// (the first letter upper case).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = { mod: 1097, a: 1098, b: 1099, c: 1100, out: 1101, staff: 1102, dead: 1104, rep: 1105, admin: 1106 } as const;
type Who = keyof typeof U;
const NAMES: Record<number, string> = {
  1097: 'SsMod', 1098: 'SsA', 1099: 'SsB', 1100: 'SsC', 1101: 'SsOut', 1102: 'SsStaff', 1104: 'SsDead', 1105: 'SsRep', 1106: 'SsAdmin',
};
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };

const bggAsked: string[] = [];
const app = buildApp({ logLevel: 'silent', trustProxy: false }, {
  live: null,
  refreshAvatar: async () => ({ result: 'unchanged', file: null }),
  checkThread: async () => 'found',
  checkUser: async (name) => {
    bggAsked.push(name);
    if (name === 'nobody') return { kind: 'missing' };
    if (name === 'bggdown') return { kind: 'unknown' };
    return { kind: 'found', name: name[0]!.toUpperCase() + name.slice(1) };
  },
});
const cookies = new Map<Who, string>();
afterAll(() => app.close());

/**
 * An API call as a test user.
 *
 * @param who - the user
 * @param method - the HTTP method
 * @param url - the path after /api
 * @param payload - the JSON body, if any
 * @returns the answer
 */
async function call(who: Who, method: 'GET' | 'PUT' | 'POST' | 'DELETE', url: string, payload?: object) {
  return app.inject({
    method,
    url: `/api${url}`,
    headers: { ...(method === 'GET' ? {} : JS), cookie: cookies.get(who)! },
    ...(payload ? { payload } : {}),
  });
}

/**
 * Checks an answer's status and, if given, its refusal code.
 *
 * @param res - the answer
 * @param status - the status expected
 * @param error - the refusal code expected, if any
 */
async function expectStatus(res: Awaited<ReturnType<typeof call>>, status: number, error?: string) {
  expect(res.statusCode, res.body).toBe(status);
  if (error) expect(res.json().error).toBe(error);
}

const seats = async (game: number) =>
  rootQuery<{ id: number; user_id: number; holder_number: number }>(
    `SELECT s.id, p.user_id, p.holder_number FROM Seats s JOIN Players p ON p.seat_id = s.id
      WHERE s.game_id = ? AND NOT EXISTS (SELECT 1 FROM Players l WHERE l.seat_id = p.seat_id AND l.holder_number > p.holder_number)
      ORDER BY s.id`,
    [game],
  );
const seat = async (id: number) => (await rootQuery<Record<string, unknown>>('SELECT * FROM Seats WHERE id = ?', [id]))[0];
const actions = async (game: number) =>
  rootQuery<{ kind: string; seat_id: number | null; user_id: number | null; requested_by: number | null }>(
    'SELECT kind, seat_id, user_id, requested_by FROM Bgg_actions WHERE game_id = ? ORDER BY id',
    [game],
  );
const events = async (game: number) =>
  Number((await rootQuery<{ n: number }>("SELECT COUNT(*) AS n FROM Live_events WHERE kind = 'game' AND game_id = ?", [game]))[0]!.n);
const fullSince = async (game: number) => (await rootQuery<{ f: unknown }>('SELECT full_since AS f FROM Games WHERE id = ?', [game]))[0]!.f;
const votes = async () =>
  rootQuery<{ id: number; voter: number; votee: number }>('SELECT id, voter, votee FROM Votes WHERE game_id = 618 ORDER BY id');
const tally = async () =>
  rootQuery<{ id: number; voter: number; votee: number }>('SELECT id, voter, votee FROM Tally WHERE game_id = 618 ORDER BY id');

describe.runIf(withFixtures)('the 5.5b moderator tools', () => {
  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 1097 AND 1106', [php.bcrypt_y.hash]);
    for (const who of Object.keys(U) as Who[]) {
      const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: NAMES[U[who]], password: PW, remember: false } });
      expect(res.statusCode, `login ${who}`).toBe(200);
      const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
      cookies.set(who, `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`);
    }
  });

  describe('sign-up', () => {
    it('joining makes a seat; the game fills; the post and GeekMail wait for the jobs service', async () => {
      const before = await events(612);
      const res = await call('out', 'POST', '/games/612/signup');
      await expectStatus(res, 200);
      const id = res.json().id as number;
      expect(await seats(612)).toEqual([
        { id: 61201, user_id: U.a, holder_number: 1 },
        { id, user_id: U.out, holder_number: 1 },
      ]);
      expect(await fullSince(612)).not.toBeNull();
      expect((await seat(id))!.signup_checked_at).not.toBeNull();
      expect(await actions(612)).toEqual([
        { kind: 'player_list', seat_id: null, user_id: null, requested_by: U.out },
        { kind: 'mail_player_joined', seat_id: id, user_id: U.out, requested_by: U.out },
      ]);
      expect(await events(612)).toBe(before + 1);
    });

    it('a full game, a second sign-up, a moderator, a blocked game state: each refused, nothing written', async () => {
      const before = await events(612);
      await expectStatus(await call('b', 'POST', '/games/612/signup'), 409, 'game_full');
      await expectStatus(await call('a', 'POST', '/games/612/signup'), 409, 'already_signed_up');
      await expectStatus(await call('mod', 'POST', '/games/612/signup'), 409, 'moderator_cant_join');
      await expectStatus(await call('b', 'POST', '/games/613/signup'), 409, 'not_in_signup');
      await expectStatus(await call('b', 'POST', '/games/999999/signup'), 404, 'game_not_found');
      expect((await seats(612)).length).toBe(2);
      expect((await actions(612)).length).toBe(2);
      expect(await events(612)).toBe(before);
    });

    it('confirming clears the question; someone not signed up is told so', async () => {
      expect((await seat(61201))!.need_to_confirm).toBe(1);
      await rootQuery('UPDATE Seats SET signup_checked_at = NULL WHERE id = 61201');
      await expectStatus(await call('a', 'PUT', '/games/612/signup/confirm'), 200);
      expect((await seat(61201))!.need_to_confirm).toBeNull();
      expect((await seat(61201))!.signup_checked_at).not.toBeNull();
      await expectStatus(await call('b', 'PUT', '/games/612/signup/confirm'), 409, 'not_signed_up');
    });

    it('leaving removes the seat, records the post and GeekMail, and the game is no longer full', async () => {
      await expectStatus(await call('out', 'DELETE', '/games/612/signup'), 200);
      expect(await seats(612)).toEqual([{ id: 61201, user_id: U.a, holder_number: 1 }]);
      expect(await fullSince(612)).toBeNull();
      expect((await actions(612)).slice(2)).toEqual([
        // A second player-list edit: the first is still waiting, so one waits (the unique key).
        { kind: 'mail_player_left', seat_id: null, user_id: U.out, requested_by: U.out },
      ]);
      expect((await actions(612)).filter((a) => a.kind === 'player_list').length).toBe(1);
      expect(await rootQuery("SELECT 1 FROM Bgg_actions WHERE game_id = 612 AND kind = 'mail_player_joined' AND seat_id IS NULL")).toHaveLength(1);
      await expectStatus(await call('out', 'DELETE', '/games/612/signup'), 409, 'not_signed_up');
    });

    it('a seat set up in a chat room leaves with its place; a seat that chatted stays', async () => {
      await expectStatus(await call('b', 'DELETE', '/games/614/signup'), 200);
      expect(await rootQuery('SELECT 1 FROM Chat_users WHERE seat_id = 61401')).toHaveLength(0);
      expect(await seat(61401)).toBeUndefined();
      await expectStatus(await call('c', 'DELETE', '/games/614/signup'), 409, 'seat_has_history');
      expect(await seat(61402)).toBeDefined();
      expect(await rootQuery('SELECT 1 FROM Chat_users WHERE seat_id = 61402')).toHaveLength(1);
    });
  });

  describe('a moderator adds and removes players', () => {
    it('adds an account; the player limit is the moderator\'s to break; outsiders and the blocked are refused', async () => {
      const res = await call('mod', 'POST', '/games/615/seats', { userId: U.b });
      await expectStatus(res, 200);
      expect(res.json()).toEqual({ id: expect.any(Number), userId: U.b });
      await expectStatus(await call('mod', 'POST', '/games/615/seats', { userId: U.b }), 409, 'already_in_game');
      await expectStatus(await call('mod', 'POST', '/games/615/seats', { userId: 1103 }), 409, 'player_blocked');
      await expectStatus(await call('mod', 'POST', '/games/615/seats', { userId: 999999 }), 400, 'bad_user');
      await expectStatus(await call('out', 'POST', '/games/615/seats', { userId: U.c }), 403, 'not_editor');
      expect((await actions(615)).map((a) => a.kind)).toEqual(['player_list']);
    });

    it('a name with an account uses it, BGG not asked; a new name is checked on BGG and takes its spelling', async () => {
      bggAsked.length = 0;
      const known = await call('mod', 'POST', '/games/615/seats', { name: ' ssc ' });
      await expectStatus(known, 200);
      expect(known.json().userId).toBe(U.c);
      expect(bggAsked).toEqual([]);

      const fresh = await call('mod', 'POST', '/games/615/seats', { name: 'ssNewbie' });
      await expectStatus(fresh, 200);
      expect(bggAsked).toEqual(['ssNewbie']);
      const [user] = await rootQuery<{ name: string; level: number }>('SELECT name, level FROM Users WHERE id = ?', [fresh.json().userId]);
      expect(user).toEqual({ name: 'SsNewbie', level: 3 });

      const missing = await call('mod', 'POST', '/games/615/seats', { name: 'nobody' });
      await expectStatus(missing, 400, 'no_bgg_user');
      await expectStatus(await call('mod', 'POST', '/games/615/seats', { name: 'bggdown' }), 502, 'bgg_error');
      expect(await rootQuery("SELECT 1 FROM Users WHERE name IN ('nobody', 'bggdown')")).toHaveLength(0);
    });

    it('removes a seat before the start; after it, players are replaced instead', async () => {
      const [first] = await seats(615);
      await expectStatus(await call('mod', 'DELETE', `/games/615/seats/${first!.id}`), 200);
      expect(await seat(first!.id)).toBeUndefined();
      await expectStatus(await call('mod', 'DELETE', '/games/616/seats/61603'), 409, 'seat_game_started');
      await expectStatus(await call('mod', 'DELETE', '/games/615/seats/61603'), 404, 'seat_not_found');
      await expectStatus(await call('out', 'DELETE', '/games/615/seats/61201'), 403, 'not_editor');
    });
  });

  describe('editing seats', () => {
    it('one seat: only the fields sent change; text trimmed; the comment cleaned', async () => {
      const before = await events(616);
      await expectStatus(
        await call('mod', 'PUT', '/games/616/seats/61601', { roleName: '  Wolf  ', team: 'Evil', modComment: '<b>sly</b><script>x</script>', deathPhase: 'Night', deathDay: 2 }),
        200,
      );
      expect(await seat(61601)).toMatchObject({
        role_name: 'Wolf', side: 'Evil', mod_comment: '<b>sly</b>', death_phase: 'Night', death_day: 2, player_alias: 'Fox', alias_color: '#112233',
      });
      await expectStatus(await call('mod', 'PUT', '/games/616/seats/61601', { team: null, roleName: '', deathPhase: null, deathDay: null }), 200);
      expect(await seat(61601)).toMatchObject({ role_name: null, side: null, death_phase: null, death_day: null, mod_comment: '<b>sly</b>' });
      expect(await events(616)).toBe(before + 2);
    });

    it("a death given here ends the seat's replacement request; other changes keep it", async () => {
      await rootQuery('UPDATE Seats SET need_replace = 1 WHERE id = 61601');
      await expectStatus(await call('mod', 'PUT', '/games/616/seats/61601', { roleName: 'Wolf' }), 200);
      expect((await seat(61601))!.need_replace).toBe(1);
      await expectStatus(await call('mod', 'PUT', '/games/616/seats/61601', { deathPhase: 'Day', deathDay: 1 }), 200);
      expect(await seat(61601)).toMatchObject({ need_replace: null, death_phase: 'Day' });
      await rootQuery('UPDATE Seats SET death_phase = NULL, death_day = NULL, role_name = NULL WHERE id = 61601');
    });

    it('many seats at once, each named; an alias another seat has is refused and nothing changes', async () => {
      await expectStatus(
        await call('mod', 'PUT', '/games/616/seats', {
          seats: [
            { seat: 61602, alias: 'Hawk', aliasColor: '#aabbcc', result: 'Won' },
            { seat: 61603, roleType: 2, alias: 'Crow' },
          ],
        }),
        200,
      );
      expect(await seat(61602)).toMatchObject({ player_alias: 'Hawk', alias_color: '#aabbcc', result_override: 'Won' });
      expect(await seat(61603)).toMatchObject({ player_alias: 'Crow', role_id: 2 });
      await expectStatus(await call('mod', 'PUT', '/games/616/seats', { seats: [{ seat: 61603, alias: 'fox' }, { seat: 61602, roleName: 'X' }] }), 409, 'alias_in_use');
      expect(await seat(61603)).toMatchObject({ player_alias: 'Crow' });
      expect(await seat(61602)).toMatchObject({ role_name: null });
    });

    it('refuses a seat of another game, an unknown role type, and a seat twice', async () => {
      await expectStatus(await call('mod', 'PUT', '/games/616/seats/61201', { roleName: 'X' }), 404, 'seat_not_found');
      await expectStatus(await call('mod', 'PUT', '/games/616/seats/61601', { roleType: 999 }), 400, 'bad_seat_value');
      await expectStatus(await call('mod', 'PUT', '/games/616/seats', { seats: [{ seat: 61601, roleName: 'X' }, { seat: 61601, roleName: 'Y' }] }), 400, 'bad_seat_value');
    });

    it('who may: moderators; staff and admins only once the game is Finished; players never', async () => {
      await expectStatus(await call('staff', 'PUT', '/games/616/seats/61601', { roleName: 'X' }), 403, 'not_editor');
      await expectStatus(await call('admin', 'PUT', '/games/616/seats/61601', { roleName: 'X' }), 403, 'not_editor');
      await expectStatus(await call('a', 'PUT', '/games/616/seats/61601', { roleName: 'X' }), 403, 'not_editor');
      await expectStatus(await call('staff', 'PUT', '/games/619/seats/61901', { result: 'Lost' }), 200);
      await expectStatus(await call('admin', 'PUT', '/games/619/seats/61901', { result: null }), 200);
      expect(await seat(61901)).toMatchObject({ result_override: null });
    });

    it('the role types list', async () => {
      const res = await call('a', 'GET', '/role-types');
      await expectStatus(res, 200);
      expect(res.json()).toEqual(expect.arrayContaining([{ id: 1, type: 'Villager' }, { id: 2, type: 'Wolf' }]));
    });
  });

  describe('assigning roles', () => {
    it('one role per seat, each seat one; a hidden role goes into the moderator\'s comment', async () => {
      await expectStatus(await call('mod', 'POST', '/games/617/roles/assign', { roles: [{ name: 'Seer', hidden: false }] }), 400, 'role_count');
      await expectStatus(
        await call('mod', 'POST', '/games/617/roles/assign', {
          roles: [
            { name: 'Seer', hidden: false },
            { name: 'Wolf', hidden: false },
            { name: 'Traitor', hidden: true },
          ],
        }),
        200,
      );
      const rows = await rootQuery<{ role_name: string | null; mod_comment: string | null }>('SELECT role_name, mod_comment FROM Seats WHERE game_id = 617 ORDER BY id');
      const given = rows.map((r) => r.role_name ?? (r.mod_comment ?? '').split(' ').pop());
      expect([...given].sort()).toEqual(['Seer', 'Traitor', 'Wolf']);
      const hidden = rows.find((r) => r.role_name === null)!;
      expect(hidden.mod_comment).toMatch(/Traitor$/);
      // Seat 61703 had a comment already: the hidden role is added after it.
      const third = (await seat(61703))!;
      if (third.role_name === null) expect(third.mod_comment).toBe('first Traitor');
      else expect(third.mod_comment).toBe('first');
      await expectStatus(await call('out', 'POST', '/games/617/roles/assign', { roles: [{ name: 'a', hidden: false }] }), 403, 'not_editor');
    });
  });

  describe('replacements', () => {
    it('the holder asks; asking again changes nothing; outsiders may not; a moderator withdraws without a GeekMail', async () => {
      await expectStatus(await call('out', 'POST', '/games/618/seats/61801/replacement'), 403, 'not_allowed');
      const first = await call('a', 'POST', '/games/618/seats/61801/replacement');
      await expectStatus(first, 200);
      expect(first.json()).toEqual({ changed: true });
      expect((await call('a', 'POST', '/games/618/seats/61801/replacement')).json()).toEqual({ changed: false });
      expect((await seat(61801))!.need_replace).toBe(1);
      expect((await call('mod', 'DELETE', '/games/618/seats/61801/replacement')).json()).toEqual({ changed: true });
      expect(await actions(618)).toEqual([
        { kind: 'thread_replacement_wanted', seat_id: 61801, user_id: U.a, requested_by: U.a },
        { kind: 'mail_replacement_wanted', seat_id: 61801, user_id: U.a, requested_by: U.a },
        { kind: 'thread_replacement_withdrawn', seat_id: 61801, user_id: U.a, requested_by: U.mod },
      ]);
      await expectStatus(await call('a', 'POST', '/games/612/seats/61201/replacement'), 409, 'not_in_progress');
    });

    it('stepping in: not while the seat no longer asks, not for a moderator or someone with a living seat', async () => {
      await expectStatus(await call('rep', 'POST', '/games/618/seats/61801/replace'), 409, 'no_longer_needed');
      await expectStatus(await call('a', 'POST', '/games/618/seats/61801/replacement'), 200);
      await expectStatus(await call('mod', 'POST', '/games/618/seats/61801/replace'), 409, 'moderator_cant_join');
      await expectStatus(await call('c', 'POST', '/games/618/seats/61801/replace'), 409, 'already_in_game');
      await expectStatus(await call('a', 'POST', '/games/618/seats/61801/replace'), 409, 'already_holds_seat');
    });

    it('a player with a dead seat steps in: the seat\'s votes and tally move to them, the request clears, and the race is lost by the next', async () => {
      const res = await call('dead', 'POST', '/games/618/seats/61801/replace');
      await expectStatus(res, 200);
      expect(res.json()).toEqual({ holderNumber: 2 });
      const [row] = await rootQuery<Record<string, unknown>>('SELECT user_id, period, number, started_at FROM Players WHERE seat_id = 61801 AND holder_number = 2');
      expect(row).toMatchObject({ user_id: U.dead, period: 'Day', number: 2 });
      expect(row!.started_at).not.toBeNull();
      expect((await seat(61801))!.need_replace).toBeNull();
      // SsA's vote and the votes on SsA are SsDead's now; SsDead's own day 1 vote was already theirs.
      expect(await votes()).toEqual([
        { id: 61801, voter: U.dead, votee: U.b },
        { id: 61802, voter: U.dead, votee: U.b },
        { id: 61803, voter: U.b, votee: U.dead },
        { id: 61804, voter: U.c, votee: U.dead },
      ]);
      expect(await tally()).toEqual(await votes());
      expect((await actions(618)).slice(-2)).toEqual([
        { kind: 'thread_player_replaced', seat_id: 61801, user_id: U.dead, requested_by: U.dead },
        { kind: 'mail_player_replaced', seat_id: 61801, user_id: U.dead, requested_by: U.dead },
      ]);
      await expectStatus(await call('rep', 'POST', '/games/618/seats/61801/replace'), 409, 'no_longer_needed');
    });

    it('undoing it moves back exactly what moved and what they did on this seat since, not their other seat\'s votes', async () => {
      // SsDead votes as the seat's holder after taking it.
      await rootQuery("INSERT INTO Posts (article_id, game_id, user_id, time_stamp, text) VALUES (61899,618,1104,NOW() + INTERVAL 1 MINUTE,'vote SsC')");
      // valid = 0, so the Votes_bi trigger leaves the tally alone; its tally row is added by hand.
      await rootQuery("INSERT INTO Votes (id, game_id, article_id, day, voter, votee, type, valid, edited) VALUES (61899,618,61899,2,1104,1100,'vote',0,0)");
      await rootQuery('INSERT INTO Tally (id, game_id, day, voter, votee, vote_article, vote_count) VALUES (61899,618,2,1104,1100,61899,4)');

      await expectStatus(await call('staff', 'DELETE', '/games/618/seats/61801/holders/latest'), 403, 'not_editor');
      await expectStatus(await call('mod', 'DELETE', '/games/618/seats/61801/holders/latest'), 200);
      expect(await rootQuery('SELECT 1 FROM Players WHERE seat_id = 61801 AND holder_number = 2')).toHaveLength(0);
      expect(await rootQuery('SELECT 1 FROM Seat_vote_moves m JOIN Players p ON p.id = m.holder_id WHERE p.seat_id = 61801')).toHaveLength(0);
      expect(await votes()).toEqual([
        { id: 61801, voter: U.dead, votee: U.b },
        { id: 61802, voter: U.a, votee: U.b },
        { id: 61803, voter: U.b, votee: U.a },
        { id: 61804, voter: U.c, votee: U.a },
        { id: 61899, voter: U.a, votee: U.c },
      ]);
      expect(await tally()).toEqual(await votes());
      await expectStatus(await call('mod', 'DELETE', '/games/618/seats/61801/holders/latest'), 409, 'no_replacement');
    });

    it("stepping into a second seat closes the dead seat's open vote of the day; undoing it opens it again", async () => {
      // SsDead's own seat still has an open day 2 vote (cast before they died that day).
      await rootQuery('INSERT INTO Tally (id, game_id, day, voter, votee, vote_article, vote_count) VALUES (61898,618,2,1104,1100,61801,1)');
      const open = async () =>
        rootQuery<{ id: number; unvote: number; unvote_article: number | null }>(
          'SELECT id, unvote, unvote_article FROM Tally WHERE game_id = 618 AND day = 2 AND voter = ? AND unvote = 0 AND nightfall = 0 ORDER BY id',
          [U.dead],
        );
      expect((await open()).map((t) => t.id)).toEqual([61898]);
      await expectStatus(await call('a', 'POST', '/games/618/seats/61801/replacement'), 200);
      await expectStatus(await call('dead', 'POST', '/games/618/seats/61801/replace'), 200);
      // Only the votes that came with SsA's seat are open; their own is closed, by no post.
      expect((await open()).map((t) => t.id)).not.toContain(61898);
      expect((await rootQuery('SELECT unvote, unvote_article FROM Tally WHERE id = 61898'))[0]).toEqual({ unvote: 1, unvote_article: null });
      expect(await rootQuery("SELECT 1 FROM Seat_vote_moves WHERE table_name = 'Tally' AND row_id = 61898 AND side = 'closed'")).toHaveLength(1);

      await expectStatus(await call('mod', 'DELETE', '/games/618/seats/61801/holders/latest'), 200);
      expect((await open()).map((t) => t.id)).toEqual([61898]);
      expect(await rootQuery('SELECT 1 FROM Seat_vote_moves WHERE row_id = 61898')).toHaveLength(0);
      await rootQuery('DELETE FROM Tally WHERE id = 61898');
      await rootQuery('UPDATE Seats SET need_replace = NULL WHERE id = 61801');
    });

    it('a moderator puts someone in on a day or night they name, without BGG posts; the refusals', async () => {
      const before = (await actions(618)).length;
      const res = await call('mod', 'POST', '/games/618/seats/61804/holders', { userId: U.rep, period: 'Night', number: 1 });
      await expectStatus(res, 200);
      expect(res.json()).toEqual({ holderNumber: 2 });
      expect((await votes()).find((v) => v.id === 61804)).toEqual({ id: 61804, voter: U.rep, votee: U.a });
      expect((await actions(618)).length).toBe(before);
      await expectStatus(await call('mod', 'POST', '/games/618/seats/61802/holders', { userId: 1103, period: 'Day', number: 2 }), 409, 'player_blocked');
      await expectStatus(await call('mod', 'POST', '/games/618/seats/61802/holders', { userId: 999999, period: 'Day', number: 2 }), 400, 'bad_user');
      await expectStatus(await call('mod', 'POST', '/games/618/seats/61802/holders', { userId: U.rep, period: 'Day', number: 2 }), 409, 'already_in_game');
      await expectStatus(await call('mod', 'POST', '/games/612/seats/61201/holders', { userId: U.rep, period: 'Day', number: 1 }), 409, 'game_not_started');
      await expectStatus(await call('staff', 'POST', '/games/618/seats/61802/holders', { userId: U.out, period: 'Day', number: 2 }), 403, 'not_editor');
      await expectStatus(await call('mod', 'DELETE', '/games/618/seats/61804/holders/latest'), 200);
      expect((await votes()).find((v) => v.id === 61804)).toEqual({ id: 61804, voter: U.c, votee: U.a });
    });
  });
});
