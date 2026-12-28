// Automod step 9: starting a game from a template (with step 10's start
// limits), and the admin automod
// page, through the real HTTP app, real logins and the real procedures, on
// the test data (fixtures.sql: users 3000 AmOwner, 3001 AmOther, 3002
// AmStaff, 3003 AmAdmin; templates 3005 Active (AmOwner's) and 3006 Test
// (AmOther's); game 3000 holds thread 93000). BGG is a fake: threads 93100
// to 93189 are there, 93199 isn't, 93198 doesn't answer. The games made
// here are deleted at the end, and the admin post's rows for other games
// right after it, so the other files see the data as it was.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AmAdminGames, AmGameCreate, AmStartable } from 'cassy-shared/api';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { callProc } from '../../src/db/callProc.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = { owner: 3000, other: 3001, staff: 3002, admin: 3003 } as const;
const NAMES: Record<number, string> = { [U.owner]: 'AmOwner', [U.other]: 'AmOther', [U.staff]: 'AmStaff', [U.admin]: 'AmAdmin' };
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };

const app = buildApp({ logLevel: 'silent', trustProxy: false, automod: true }, {
  live: null,
  refreshAvatar: async () => ({ result: 'unchanged', file: null }),
  checkThread: async (id) => (id === 93199 ? 'missing' : id === 93198 ? 'unknown' : 'found'),
  checkUser: async () => ({ kind: 'unknown' }),
});
const cookies: Record<number, string> = {};
/** The games this file makes, deleted at the end. */
const made: number[] = [];

/**
 * Logs a fixture user in.
 *
 * @param id - the user
 * @returns their login cookie
 */
async function login(id: number): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: NAMES[id], password: PW, remember: false } });
  expect(res.statusCode, `${NAMES[id]}: ${res.body}`).toBe(200);
  const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
  return `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`;
}

/**
 * An API call as a user.
 *
 * @param who - the user, or null: logged out
 * @param method - GET or POST
 * @param url - the path after /api
 * @param payload - the JSON body, if any
 * @returns the answer
 */
function call(who: number | null, method: 'GET' | 'POST', url: string, payload?: unknown) {
  return app.inject({
    method,
    url: `/api${url}`,
    headers: { ...(method === 'GET' ? {} : JS), ...(who === null ? {} : { cookie: cookies[who] }) },
    ...(payload === undefined ? {} : { payload: payload as object }),
  });
}

/**
 * Starts a game; it must work.
 *
 * @param who - the user
 * @param g - the game
 * @returns the new game's id (remembered for the clean-up)
 */
async function start(who: number, g: AmGameCreate): Promise<number> {
  const res = await call(who, 'POST', '/automod/games', g);
  expect(res.statusCode, res.body).toBe(200);
  const id = (res.json() as { gameId: number }).gameId;
  made.push(id);
  return id;
}

/**
 * The answer's status and refusal code.
 *
 * @param res - the answer
 * @returns "status code"
 */
const refusal = (res: Awaited<ReturnType<typeof call>>): string => `${res.statusCode} ${res.json().error}`;

/**
 * A game from the Active template 3005: Standard, starts when full.
 *
 * @param over - fields to change from the default
 * @returns the body for POST /api/automod/games
 */
const standard = (over: Partial<AmGameCreate> = {}): AmGameCreate => ({
  templateId: 3005,
  title: 'Moonrise',
  threadId: 93101,
  tieBreak: 'lhlv',
  deadlines: { speed: 'Standard', dusk: '16:00', dawn: '23:59' },
  startsWhenFull: true,
  start: null,
  weekends: false,
  ...over,
});

/**
 * The game's outbox rows with their stored text, oldest first.
 *
 * @param game - the game
 * @returns kind, subject and body of each
 */
const outbox = (game: number) =>
  rootQuery<{ id: number; kind: string; subject: string | null; body: string | null; requested_by: number | null }>(
    'SELECT a.id, a.kind, t.subject, t.body, a.requested_by FROM Bgg_actions a LEFT JOIN Bgg_action_texts t ON t.action_id = a.id WHERE a.game_id = ? ORDER BY a.id',
    [game],
  );

describe.runIf(withFixtures)('starting automod games and the admin automod page (step 9)', () => {
  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 3000 AND 3003', [php.bcrypt_y.hash]);
    for (const id of Object.values(U)) cookies[id] = await login(id);
  });

  afterAll(async () => {
    // The test schema (sql/werewolf_schema.sql) has Live_events.game_id as
    // ON DELETE RESTRICT, though migration 24 (and so the VM) has CASCADE:
    // clear the games' live events first so game_delete works on both.
    for (const id of made) {
      await rootQuery('DELETE FROM Live_events WHERE game_id = ?', [id]);
      await callProc('admin', 'game_delete', [U.admin, id]);
    }
    await rootQuery('DELETE FROM Remember_tokens WHERE user_id BETWEEN 3000 AND 3003');
    await app.close();
  });

  it('lists the templates you may start: Active, your own Test ones, and every Test one for an admin', async () => {
    expect((await call(null, 'GET', '/automod/start')).statusCode).toBe(401);
    const ours = async (who: number) =>
      ((await call(who, 'GET', '/automod/start')).json() as AmStartable).filter((t) => t.id === 3005 || t.id === 3006).map((t) => t.id);
    expect(await ours(U.owner)).toEqual([3005]);
    expect(await ours(U.other)).toEqual([3005, 3006]);
    expect(await ours(U.admin)).toEqual([3005, 3006]);
    const list = (await call(U.staff, 'GET', '/automod/start')).json() as AmStartable;
    expect(list.find((t) => t.id === 3005)).toEqual({ id: 3005, name: 'Am Start', ownerName: 'AmOwner', players: 5, mode: 'Active', description: '<p>Start me.</p>' });
  });

  it('refuses what may not start: logged out, another player’s Test template, no such template, a bad or used thread, bad settings', async () => {
    expect((await call(null, 'POST', '/automod/games', standard())).statusCode).toBe(401);
    expect(refusal(await call(U.owner, 'POST', '/automod/games', standard({ templateId: 3006 })))).toBe('403 am_cannot_start');
    expect(refusal(await call(U.owner, 'POST', '/automod/games', standard({ templateId: 3999 })))).toBe('404 am_template_not_found');
    expect(refusal(await call(U.owner, 'POST', '/automod/games', standard({ threadId: 93199 })))).toBe('400 bad_thread');
    expect(refusal(await call(U.owner, 'POST', '/automod/games', standard({ threadId: 93198 })))).toBe('502 bgg_error');
    expect(refusal(await call(U.owner, 'POST', '/automod/games', standard({ threadId: 93000 })))).toBe('409 thread_in_use');
    for (const bad of [
      standard({ deadlines: { speed: 'Standard', dusk: '16:00', dawn: '16:00' } }),
      standard({ startsWhenFull: false, start: null }),
      standard({ title: ' ' }),
      { ...standard(), tieBreak: 'coin' },
    ]) {
      expect((await call(U.owner, 'POST', '/automod/games', bad)).statusCode).toBe(400);
    }
    expect(await rootQuery("SELECT id FROM Games WHERE title LIKE 'Auto-mod: Moonrise%'")).toEqual([]);
  });

  it('refuses a new game while automod is switched off (CASSY_AUTOMOD not on), writing nothing', async () => {
    const off = buildApp({ logLevel: 'silent', trustProxy: false }, { live: null, checkThread: async () => 'found' });
    try {
      const games = async () => Number((await rootQuery<{ n: number }>("SELECT COUNT(*) AS n FROM Games WHERE title LIKE 'Auto-mod:%'"))[0]!.n);
      const before = await games();
      const res = await off.inject({
        method: 'POST',
        url: '/api/automod/games',
        headers: { ...JS, cookie: cookies[U.owner]! },
        payload: standard({ title: 'Switched off' }),
      });
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ error: 'automod_off' });
      expect((res.json() as { message: string }).message).toContain('Cassandra');
      expect(await games()).toBe(before);
    } finally {
      await off.close();
    }
  });

  it('a Standard game with your thread: Sign-up, Cassandra moderates, deadlines stored as chosen, the rules post then the player list', async () => {
    const id = await start(U.owner, standard());
    const [g] = await rootQuery(
      `SELECT title, status, thread_id, description, swf, DATE(start_date) = CURDATE() AS today, aprox_length, max_players, complex, game_order,
              auto_vt, deadline_speed, lynch_time, na_deadline, day_length, automod_id, automod_state, automod_weekend,
              automod_timestamp > NOW() - INTERVAL 1 MINUTE AS stamped, automod_started_by,
              automod_started_at > NOW() - INTERVAL 1 MINUTE AS started_now
         FROM Games WHERE id = ?`,
      [id],
    );
    expect(g).toEqual({
      title: 'Auto-mod: Moonrise', status: 'Sign-up', thread_id: 93101, description: '<p>Start me.</p>', swf: 'Yes', today: 1,
      aprox_length: 7, max_players: 5, complex: 'Low', game_order: 'on', auto_vt: 'lhlv', deadline_speed: 'Standard',
      lynch_time: '16:00:00', na_deadline: '23:59:00', day_length: null, automod_id: 3005, automod_state: 'signup', automod_weekend: null, stamped: 1,
      automod_started_by: U.owner, started_now: 1,
    });
    expect(await rootQuery('SELECT user_id FROM Moderators WHERE game_id = ?', [id])).toEqual([{ user_id: 306 }]);
    const rows = await outbox(id);
    expect(rows.map((r) => [r.kind, r.requested_by])).toEqual([['thread_text', U.owner], ['player_list', U.owner]]);
    const post = rows[0]!.body!;
    expect(post).toMatch(/^Dusk is 4:00 PM BGG time\. Dawn is 11:59 PM BGG time\. Ties: longest held last vote\./);
    expect(post).toContain('Cassandra is moderating this game by herself.');
    expect(post).toContain('[b]Important Information:[/b]\nTiebreaker: longest held last vote\nDusk: 4:00 PM BGG time\nDawn: 11:59 PM BGG time\nWeekend Policy: This game will not run over the weekend.\n}r');
    expect(post).toContain('[b]This game will start when full.[/b]');
    expect(await rootQuery('SELECT step FROM AM_game_log WHERE game_id = ?', [id])).toEqual([{ step: 'created' }]);
    expect(refusal(await call(U.other, 'POST', '/automod/games', standard({ title: 'Again' })))).toBe('409 thread_in_use');
  });

  it('a Fast game with a start time and no thread: Cassandra makes the thread (held while that is off); your Test template; weekends', async () => {
    const id = await start(U.other, {
      templateId: 3006,
      title: '  Blitz  ',
      threadId: null,
      tieBreak: 'lhv',
      deadlines: { speed: 'Fast', dayMinutes: 90, nightMinutes: 30 },
      startsWhenFull: false,
      start: '2027-03-01T20:30:00Z',
      weekends: true,
    });
    const [g] = await rootQuery('SELECT title, thread_id, swf, start_date, lynch_time, day_length, night_length, auto_vt, automod_weekend FROM Games WHERE id = ?', [id]);
    expect(g).toEqual({
      title: 'Auto-mod: Blitz', thread_id: null, swf: 'No', start_date: '2027-03-01 14:30:00', lynch_time: null,
      day_length: '01:30:00', night_length: '00:30:00', auto_vt: 'lhv', automod_weekend: 1,
    });
    const rows = await outbox(id);
    expect(rows.map((r) => [r.kind, r.subject])).toEqual([['thread_create', 'Auto-mod: Blitz']]);
    expect(rows[0]!.body).toMatch(/^Rules 1 hour 30 minutes after dawn/);
    expect(rows[0]!.body).toContain('This is a Fast game.\nDay length: 1 hour 30 minutes\nNight length: 30 minutes\nWeekend Policy: This game will run over the weekend.');
    expect(rows[0]!.body).toContain("[b]This game will not start until Mon. Mar 1, 2027 at 2:30 PM. If it isn't full by then, it will start as soon as it is full.[/b]");
    // An admin may start any Test template.
    await start(U.admin, standard({ templateId: 3006, threadId: 93102, title: 'Admin trial' }));
  });

  it("the start limits: two in Sign-up per player, 5 in 30 days (canceled ones too), 20 in Sign-up on the site; admins exempt", async () => {
    // AmStaff (level 2) has the limits; threads 93110 on are free in the fake BGG.
    // The games made here are deleted at the end, so the tests after see none of them.
    const before = made.length;
    let thread = 93110;
    const next = (title: string) => standard({ title, threadId: thread++ });
    const cancel = (ids: number[]) => rootQuery(`UPDATE Games SET status = 'Canceled' WHERE id IN (${ids.map(() => '?').join(',')})`, ids);
    const first = [await start(U.staff, next('One')), await start(U.staff, next('Two'))];
    expect(refusal(await call(U.staff, 'POST', '/automod/games', next('Three')))).toBe('409 am_limit_signup');
    await cancel(first);
    const second = [await start(U.staff, next('Three')), await start(U.staff, next('Four'))];
    await cancel(second);
    await cancel([await start(U.staff, next('Five'))]);
    // Five started in 30 days, none in Sign-up now: the 30-day limit.
    const refused = await call(U.staff, 'POST', '/automod/games', next('Six'));
    expect(refusal(refused)).toBe('409 am_limit_started');
    expect(refused.json().message).toBe("You've started 5 automod games in the last 30 days, the most allowed. Please try again later.");
    // Older than 30 days no longer counts.
    await rootQuery('UPDATE Games SET automod_started_at = NOW() - INTERVAL 31 DAY WHERE automod_started_by = ?', [U.staff]);
    const sixth = await start(U.staff, next('Six'));
    // The template's page links each game to its thread.
    const t = (await call(U.staff, 'GET', '/automod/templates/3005')).json() as { games: { id: number; threadId: number | null }[] };
    expect(t.games.find((g) => g.id === sixth)?.threadId).toBe(thread - 1);
    // The site: fill Sign-up to 20 automod games with placeholder games.
    const n = Number((await rootQuery<{ n: number }>("SELECT COUNT(*) AS n FROM Games WHERE automod_id IS NOT NULL AND status = 'Sign-up'"))[0]!.n);
    for (let i = n; i < 20; i++) {
      const r = await rootQuery<{ id: number }>("INSERT INTO Games (title, status, automod_id, automod_state) VALUES ('Auto-mod: filler', 'Sign-up', 3005, 'signup') RETURNING id");
      made.push(r[0]!.id);
    }
    expect(refusal(await call(U.other, 'POST', '/automod/games', next('Full site')))).toBe('409 am_limit_site');
    // An admin is exempt from all three: past 20 on the site, and a third in Sign-up.
    await start(U.admin, next('Admin one'));
    await start(U.admin, next('Admin two'));
    await start(U.admin, next('Admin three'));
    expect(Number((await rootQuery<{ n: number }>("SELECT COUNT(*) AS n FROM Games WHERE automod_id IS NOT NULL AND status = 'Sign-up'"))[0]!.n)).toBeGreaterThan(20);
    for (const id of made.splice(before)) {
      await rootQuery("UPDATE Games SET status = 'Sign-up' WHERE id = ?", [id]); // game_delete takes only Sign-up games
      await rootQuery('DELETE FROM Live_events WHERE game_id = ?', [id]);
      await callProc('admin', 'game_delete', [U.admin, id]);
    }
  });

  it('the admin page: level 1 only; the games still going, the post each waits for, the log', async () => {
    expect((await call(U.staff, 'GET', '/admin/automod-games')).statusCode).toBe(403);
    const [first] = made;
    const list = (await call(U.admin, 'GET', '/admin/automod-games')).json() as AmAdminGames;
    const game = list.find((g) => g.id === first)!;
    expect(game).toMatchObject({
      title: 'Auto-mod: Moonrise', threadId: 93101, status: 'Sign-up', state: 'signup', template: { id: 3005, name: 'Am Start' }, wait: null, stuck: false,
    });
    expect(game.log).toEqual([{ at: expect.stringMatching(/Z$/), step: 'created', message: 'Made from Am Start by AmOwner.' }]);
    // Newest first.
    expect(list.map((g) => g.id).filter((id) => made.includes(id))).toEqual([...made].reverse());
  });

  it('resume: a game stopped on a failed post goes on, the post found by the admin or posted again', async () => {
    const [a, b] = made as [number, number];
    // Each waits on a Dawn post: a given up, b with an unknown result.
    for (const [game, gaveUp] of [[a, 1], [b, 0]] as const) {
      await rootQuery("INSERT INTO Bgg_actions (kind, game_id, sending_at, gave_up_at, last_error) VALUES ('thread_text', ?, NOW(3), IF(?, NOW(3), NULL), 'BGG said no')", [game, gaveUp]);
      await rootQuery("INSERT INTO Bgg_action_texts (action_id, subject, body) VALUES ((SELECT MAX(id) FROM Bgg_actions WHERE game_id = ?), NULL, '[b][Dawn][/b]')", [game]);
      await rootQuery("UPDATE Games SET automod_state = 'dawn_wait', automod_wait_action_id = (SELECT MAX(id) FROM Bgg_actions WHERE game_id = ?) WHERE id = ?", [game, game]);
    }
    const list = (await call(U.admin, 'GET', '/admin/automod-games')).json() as AmAdminGames;
    expect(list.find((g) => g.id === a)).toMatchObject({ stuck: true, wait: { kind: 'thread_text', unknown: false, error: 'BGG said no', gaveUpAt: expect.any(String) } });
    expect(list.find((g) => g.id === b)).toMatchObject({ stuck: true, wait: { unknown: true, gaveUpAt: null } });

    expect((await call(U.staff, 'POST', `/admin/automod-games/${a}/resume`, { postId: null })).statusCode).toBe(403);
    // a: posted again, the same text; the game waits on the new row.
    expect((await call(U.admin, 'POST', `/admin/automod-games/${a}/resume`, { postId: null })).statusCode).toBe(200);
    const [ga] = await rootQuery<{ wait: number }>('SELECT automod_wait_action_id AS wait FROM Games WHERE id = ?', [a]);
    const rowsA = await outbox(a);
    expect(rowsA.at(-1)).toMatchObject({ id: ga!.wait, kind: 'thread_text', body: '[b][Dawn][/b]', requested_by: U.admin });
    // b: the admin found it as article 9301001: it counts as sent.
    expect((await call(U.admin, 'POST', `/admin/automod-games/${b}/resume`, { postId: 9301001 })).statusCode).toBe(200);
    const [wb] = await rootQuery('SELECT b.result_post_id, b.sent_at IS NOT NULL AS sent, b.gave_up_at FROM Games g JOIN Bgg_actions b ON b.id = g.automod_wait_action_id WHERE g.id = ?', [b]);
    expect(wb).toEqual({ result_post_id: 9301001, sent: 1, gave_up_at: null });
    const after = (await call(U.admin, 'GET', '/admin/automod-games')).json() as AmAdminGames;
    expect(after.filter((g) => g.id === a || g.id === b).map((g) => g.stuck)).toEqual([false, false]);
    expect(after.find((g) => g.id === b)!.log[0]).toMatchObject({ step: 'admin', message: 'AmAdmin found the post in the thread (article 9301001).' });
    expect(after.find((g) => g.id === a)!.log[0]).toMatchObject({ step: 'admin', message: 'AmAdmin had the post sent again.' });
    // Not stopped now, so nothing to resume; not an automod game at all.
    expect(refusal(await call(U.admin, 'POST', `/admin/automod-games/${a}/resume`, { postId: null }))).toBe('409 am_not_stuck');
    expect(refusal(await call(U.admin, 'POST', '/admin/automod-games/1/resume', { postId: null }))).toBe('404 game_not_found');
  });

  it("the admin's post: Cassandra posts it in every automod game still going that has a thread", async () => {
    expect((await call(U.staff, 'POST', '/admin/automod-post', { message: 'Hello' })).statusCode).toBe(403);
    expect((await call(U.admin, 'POST', '/admin/automod-post', { message: '   ' })).statusCode).toBe(400);
    const before = (await rootQuery<{ m: number }>('SELECT COALESCE(MAX(id), 0) AS m FROM Bgg_actions'))[0]!.m;
    const res = await call(U.admin, 'POST', '/admin/automod-post', { message: 'Maintenance tonight.' });
    expect(res.statusCode).toBe(200);
    const sent = await rootQuery<{ game_id: number; body: string }>(
      'SELECT a.game_id, t.body FROM Bgg_actions a JOIN Bgg_action_texts t ON t.action_id = a.id WHERE a.id > ? ORDER BY a.id',
      [before],
    );
    expect((res.json() as { games: number }).games).toBe(sent.length);
    const [moonrise, blitz, trial] = made as [number, number, number];
    // Blitz has no thread yet.
    expect(sent.map((s) => s.game_id)).toEqual(expect.arrayContaining([moonrise, trial]));
    expect(sent.map((s) => s.game_id)).not.toContain(blitz);
    expect(new Set(sent.map((s) => s.body))).toEqual(new Set(['Maintenance tonight.']));
    const [logged] = await rootQuery<{ message: string }>("SELECT message FROM AM_game_log WHERE game_id = ? AND step = 'admin' ORDER BY id DESC LIMIT 1", [moonrise]);
    expect(logged!.message).toBe('AmAdmin posted a message to every automod game.');
    // Put the other files' games back as they were.
    const others = sent.map((s) => s.game_id).filter((g) => !made.includes(g));
    if (others.length > 0) {
      await rootQuery(`DELETE t FROM Bgg_action_texts t JOIN Bgg_actions a ON a.id = t.action_id WHERE a.id > ? AND a.game_id IN (${others.join(',')})`, [before]);
      await rootQuery(`DELETE FROM Bgg_actions WHERE id > ? AND game_id IN (${others.join(',')})`, [before]);
      await rootQuery(`DELETE FROM AM_game_log WHERE step = 'admin' AND game_id IN (${others.join(',')})`);
    }
  });
});
