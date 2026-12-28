// Players and their pages (step 5.4a) through the real HTTP app, real logins
// and the real procedures, on the test data only (fixtures.sql: users
// 1070-1078, games 570-578). Who sees roles and results in "games played" is
// checked per viewer and game state; comments, profiles and passwords only
// ever change your own.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameModerated, GamesPlayed, PlayedGame, PlayedWith, PlayerSummary, Profile, Ranks, WolfyAward, WotwWeek } from 'cassy-shared/api';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = {
  mod: 1070, ann: 1071, bob: 1072, out: 1073, staff: 1074, admin: 1075, blocked: 1076, cara: 1077, pass: 1078,
} as const;
type Who = Exclude<keyof typeof U, 'blocked'>;
const NAMES: Record<number, string> = {
  1070: 'PlMod', 1071: 'PlAnn', 1072: 'PlBob', 1073: 'PlOut', 1074: 'PlStaff', 1075: 'PlAdmin', 1076: 'PlBlocked',
  1077: 'PlCara', 1078: 'PlPass',
};
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };

const app = buildApp({ logLevel: 'silent', trustProxy: false }, {
  live: null,
  refreshAvatar: async () => ({ result: 'unchanged', file: null }),
});
const cookies = new Map<Who, string>();
afterAll(() => app.close());

function cookieFrom(res: { headers: Record<string, unknown> }): string {
  const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
  return `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`;
}

async function login(id: number, password = PW): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: NAMES[id], password, remember: false } });
  expect(res.statusCode, `login ${NAMES[id]}`).toBe(200);
  return cookieFrom(res);
}

async function blockedCookie(): Promise<string> {
  await rootQuery('UPDATE Users SET level = 3 WHERE id = ?', [U.blocked]);
  const cookie = await login(U.blocked);
  await rootQuery('UPDATE Users SET level = 0 WHERE id = ?', [U.blocked]);
  return cookie;
}

async function call(who: Who | 'guest' | 'blockedNow', method: 'GET' | 'PUT' | 'POST', url: string, payload?: object, cookie?: string) {
  const c = cookie ?? (who === 'guest' ? undefined : who === 'blockedNow' ? await blockedCookie() : cookies.get(who));
  return app.inject({
    method,
    url: `/api${url}`,
    headers: { ...(method === 'GET' ? {} : JS), ...(c ? { cookie: c } : {}) },
    ...(payload ? { payload } : {}),
  });
}

async function json<T>(who: Who, url: string): Promise<T> {
  const res = await call(who, 'GET', url);
  expect(res.statusCode, `${who} GET ${url}: ${res.body}`).toBe(200);
  return res.json() as T;
}

const ANN_PROFILE = {
  realName: 'Ann Example', email: 'ann@example.com', twitter: null, nameOrigin: null, birthday: '1990-01-01', gender: 'F',
  location: 'Somewhere', timeZone: 'R', mbti: null, freeHours: null, job: null, family: 'two cats', religion: null,
  maxMessages: 50, comments: 'hi', chatColor: '#123456',
} as const;

describe.runIf(withFixtures)('the 5.4a player pages', () => {
  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 1070 AND 1078', [php.bcrypt_y.hash]);
    for (const who of Object.keys(U) as (keyof typeof U)[]) {
      if (who !== 'blocked') cookies.set(who, await login(U[who]));
    }
  });

  describe('who may call', () => {
    const READS = ['/players/by-name/PlAnn', '/players/1071', '/players/1071/games-played', '/players/1071/games-moderated',
      '/players/1071/played-with', '/players/1071/played-with?with=1072', '/players/1071/profile', '/wolfys', '/wotw'];

    it.each(READS)('%s: 401 logged out and blocked, 200 logged in', async (url) => {
      expect((await call('guest', 'GET', url)).statusCode).toBe(401);
      const blocked = await call('blockedNow', 'GET', url);
      expect(blocked.statusCode).toBe(401);
      expect(blocked.json().error).toBe('blocked');
      for (const who of ['out', 'ann', 'mod', 'staff', 'admin'] as const) {
        expect((await call(who, 'GET', url)).statusCode, `${who} ${url}`).toBe(200);
      }
    });

    it('the ranks are public', async () => {
      expect((await call('guest', 'GET', '/ranks')).statusCode).toBe(200);
      expect((await call('out', 'GET', '/ranks')).statusCode).toBe(200);
    });

    it.each(['/players/99999', '/players/99999/games-played', '/players/99999/games-moderated', '/players/99999/played-with',
      '/players/99999/profile', '/players/1071/played-with?with=99999', '/players/by-name/NoSuchPlayerHere'])(
      '%s: an unknown player is 404',
      async (url) => {
        const res = await call('out', 'GET', url);
        expect(res.statusCode).toBe(404);
        expect(res.json().error).toBe('player_not_found');
      },
    );

    it('writes need a login; adding a Wolf of the Week needs level 1 or 2', async () => {
      expect((await call('guest', 'PUT', '/me/profile', ANN_PROFILE)).statusCode).toBe(401);
      expect((await call('guest', 'PUT', '/games/570/comment', { text: 'x' })).statusCode).toBe(401);
      const wotw = { player: U.cara, num: 9100, startDate: '2026-01-05', threadId: 591000 };
      expect((await call('ann', 'POST', '/wotw', wotw)).statusCode).toBe(403);
      expect((await call('mod', 'POST', '/wotw', wotw)).statusCode).toBe(403);
    });
  });

  it('finds a player by name, ignoring case', async () => {
    expect(await json('out', '/players/by-name/plann')).toEqual({ id: U.ann, name: 'PlAnn' });
  });

  describe('the stats page', () => {
    it('counts, ranks, played-with without the player, awards and every Wolf of the Week', async () => {
      const s = await json<PlayerSummary>('out', '/players/1071');
      const [rank] = await rootQuery<{ games_played: number; rank: number }>('SELECT games_played, `rank` FROM Users_game_ranks WHERE user_id = ?', [U.ann]);
      expect(s.played).toEqual({ games: Number(rank!.games_played), rank: Number(rank!.rank) });
      // Each game once: Ann holds two seats in game 577 (her own, then a replacement).
      const [own] = await rootQuery<{ n: number }>(
        "SELECT COUNT(DISTINCT p.game_id) AS n FROM Players p JOIN Games g ON g.id = p.game_id WHERE p.user_id = ? AND g.number <> 0 AND g.status IN ('In Progress', 'Finished')",
        [U.ann],
      );
      const [seats] = await rootQuery<{ n: number }>(
        "SELECT COUNT(*) AS n FROM Players p JOIN Games g ON g.id = p.game_id WHERE p.user_id = ? AND g.number <> 0 AND g.status IN ('In Progress', 'Finished')",
        [U.ann],
      );
      expect(Number(seats!.n)).toBeGreaterThan(Number(own!.n));
      expect(s.played.games).toBe(Number(own!.n));
      expect(s.moderated).toEqual({ games: 0, rank: null });
      // Finished games 570, 571, 577: Bob and Cara (not Ann herself).
      expect(s.playedWith).toBe(2);
      expect(s.wolfys).toEqual([{ award: 'Best', year: 2025, post: 57001, game: null }]);
      expect(s.wotw.map((w) => w.num)).toEqual([9001, 9002]);
      expect(s.wotw[0]).toEqual({ num: 9001, startDate: '2025-01-06', threadId: 590001 });
    });

    it('the six lists', async () => {
      const s = await json<PlayerSummary>('out', '/players/1071');
      expect(s.lists.signedUp.map((g) => g.id)).toEqual([573]);
      expect(s.lists.signedUp[0]).toMatchObject({ startsWhenFull: true, complex: 'Newbie', moderators: [{ id: U.mod, name: 'PlMod' }] });
      expect(s.lists.playing.map((g) => g.id)).toEqual([572]);
      // Where she holds the seat now, Finished, newest end first; 571 went to Bob.
      expect(s.lists.lastPlayed.map((g) => g.id)).toEqual([577, 570]);
      expect(s.lists.lastPlayed[1]!.posts).toBe(2);
      const m = await json<PlayerSummary>('out', '/players/1070');
      expect(m.lists.moderating.map((g) => g.id)).toEqual([572]);
      expect(m.lists.willModerate.map((g) => g.id)).toEqual([573]);
      expect(m.lists.lastModerated.map((g) => g.id)).toEqual([577, 571, 570]);
      expect(m.wolfys).toEqual([{ award: 'Best', year: 2026, post: 57002, game: { id: 570, threadId: 1570, title: 'Pl first' } }]);
    });
  });

  describe('games played', () => {
    const rows = async (who: Who) => (await json<GamesPlayed>(who, '/players/1071/games-played')).games;

    it('lists every seat by game, then seat, with its holders', async () => {
      const games = await rows('out');
      expect(games.map((g) => [g.game.id, g.seatId])).toEqual([
        [570, 57001], [571, 57101], [572, 57201], [574, 57401], [576, 57601], [577, 57701], [577, 57703],
      ]);
      const second = games.find((g) => g.game.id === 571)!;
      expect(second.holders).toEqual([
        { id: U.ann, name: 'PlAnn', holderNumber: 1, period: null, number: null },
        { id: U.bob, name: 'PlBob', holderNumber: 2, period: 'Day', number: 2 },
      ]);
      expect(games.find((g) => g.seatId === 57703)!.holderNumber).toBe(2);
    });

    it('an outsider sees roles only once the (main) game is Finished', async () => {
      const games = await rows('out');
      const shown = Object.fromEntries(games.map((g) => [g.seatId, g.visible]));
      expect(shown).toEqual({ 57001: true, 57101: true, 57201: false, 57401: false, 57601: false, 57701: true, 57703: true });
      const running = games.find((g) => g.seatId === 57201)!;
      expect(running).toMatchObject({ result: null, roleName: null, roleType: null, side: null, death: null, comment: null });
      // The running sub-thread already has a winner: still nothing.
      expect(games.find((g) => g.seatId === 57401)).toMatchObject({ result: null, roleName: null, side: null });
      expect(games.find((g) => g.seatId === 57001)).toMatchObject({
        result: 'Won', roleName: 'Seer', roleType: 'Villager', side: 'Good', death: { phase: 'Day', day: 3 }, comment: 'my <b>best</b> game',
      });
      expect(games.find((g) => g.seatId === 57101)).toMatchObject({ result: 'Lost', side: 'Evil' });
    });

    it('the player sees her own rows; the moderator the games he edits', async () => {
      expect((await rows('ann')).every((g) => g.visible)).toBe(true);
      const mod = Object.fromEntries((await rows('mod')).map((g) => [g.seatId, g.visible]));
      expect(mod).toMatchObject({ 57201: true, 57401: true, 57601: false });
      const admin = Object.fromEntries((await rows('admin')).map((g) => [g.seatId, g.visible]));
      // An admin edits only Finished games (as the game page): the running ones stay hidden.
      expect(admin).toMatchObject({ 57201: false, 57601: false });
    });

    it('counts results over Finished games only', async () => {
      const r = (await json<GamesPlayed>('out', '/players/1071/games-played')).results;
      // 570 Won (Good), 571 Lost (Evil), 577 two Good seats Lost; not 574's early winner.
      expect(r.all).toEqual({ Won: 1, Lost: 3, Other: 0, Unknown: 0, decided: 4 });
      expect(r.Good).toEqual({ Won: 1, Lost: 2, Other: 0, Unknown: 0, decided: 3 });
      expect(r.Evil).toEqual({ Won: 0, Lost: 1, Other: 0, Unknown: 0, decided: 1 });
    });
  });

  it('games moderated: no sign-ups, no sub-threads, comments cleaned', async () => {
    const games = await json<GameModerated[]>('out', '/players/1070/games-moderated');
    expect(games.map((g) => g.id)).toEqual([570, 571, 572, 577]);
    expect(games[0]).toMatchObject({ comment: 'great game', posts: 1, status: 'Finished' });
  });

  it('played with: counts per other player, and the games two shared', async () => {
    const counts = await json<PlayedWith[]>('out', '/players/1071/played-with');
    expect(counts).toEqual([
      { id: U.bob, name: 'PlBob', games: 3 },
      { id: U.cara, name: 'PlCara', games: 3 },
    ]);
    const shared = await json<PlayedGame[]>('out', '/players/1071/played-with?with=1077');
    // Players_all lists a replaced holder too: Ann shared 571 with Cara before Bob took over.
    expect(shared.map((g) => g.id)).toEqual([570, 571, 577]);
  });

  describe('profiles', () => {
    it('everyone logged in sees the same fields; only the owner her birthday', async () => {
      const p = await json<Profile>('out', '/players/1071/profile');
      expect(p).toMatchObject({
        hasProfile: true, realName: 'Ann Example', email: 'ann@example.com', location: 'Somewhere', gender: 'F',
        birthday: null, mine: false, family: 'two cats', maxMessages: 50, chatColor: '#123456',
        timeZone: { zone: 'R', gmt: -5, description: 'Eastern Standard' },
      });
      expect(p.age).toBeGreaterThanOrEqual(36);
      expect(p.comments).toContain('href="https://example.com/"');
      expect(p.comments).not.toContain('script');
      expect(p.wotw).toHaveLength(2);
      expect(await json<Profile>('ann', '/players/1071/profile')).toMatchObject({ birthday: '1990-01-01', mine: true });
      expect(await json<Profile>('out', '/players/1072/profile')).toMatchObject({ hasProfile: false, realName: null, timeZone: null });
    });

    it('the avatar is its /avatars/ address, never the bare file name', async () => {
      try {
        await rootQuery("UPDATE Bio SET avatar = '1071-9001.webp' WHERE user_id = 1071");
        expect((await json<Profile>('out', '/players/1071/profile')).avatar).toBe('/avatars/1071-9001.webp');
        await rootQuery("UPDATE Bio SET avatar = 'Ann.jpg' WHERE user_id = 1071");
        expect((await json<Profile>('out', '/players/1071/profile')).avatar).toBeNull();
      } finally {
        await rootQuery('UPDATE Bio SET avatar = NULL WHERE user_id = 1071');
      }
    });

    it('saves only your own, cleaned', async () => {
      const res = await call('cara', 'PUT', '/me/profile', { ...ANN_PROFILE, realName: '  Cara  ', comments: '<script>x()</script>hey', birthday: null });
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toMatchObject({ id: U.cara, realName: 'Cara', comments: 'hey', mine: true });
      const [ann] = await rootQuery<{ rl_name: string }>('SELECT rl_name FROM Bio WHERE user_id = ?', [U.ann]);
      expect(ann!.rl_name).toBe('Ann Example');
    });

    it('refuses what cannot be stored', async () => {
      const zone = await call('cara', 'PUT', '/me/profile', { ...ANN_PROFILE, timeZone: 'Q' });
      expect(zone.statusCode).toBe(400);
      expect(zone.json().error).toBe('bad_time_zone');
      const born = await call('cara', 'PUT', '/me/profile', { ...ANN_PROFILE, birthday: '2999-01-01' });
      expect(born.json().error).toBe('bad_birthday');
      expect((await call('cara', 'PUT', '/me/profile', { ...ANN_PROFILE, chatColor: 'red' })).json().error).toBe('bad_request');
      expect((await call('cara', 'PUT', '/me/profile', { ...ANN_PROFILE, comments: 'x'.repeat(2001) })).statusCode).toBe(400);
    });
  });

  describe('comments', () => {
    const comment = async (seat: number, user: number) =>
      (await rootQuery<{ comment: string | null }>('SELECT comment FROM Players WHERE seat_id = ? AND user_id = ?', [seat, user]))[0]!.comment;

    it('on a game you played, on your own holder row, cleaned', async () => {
      const res = await call('bob', 'PUT', '/games/571/comment', { text: 'mine <script>x()</script>now' });
      expect(res.statusCode, res.body).toBe(200);
      expect(res.json()).toEqual({ seatId: 57101 });
      expect(await comment(57101, U.bob)).toBe('mine now');
      expect(await comment(57101, U.ann)).toBeNull();
      expect((await call('bob', 'PUT', '/games/571/comment', { text: '  ' })).statusCode).toBe(200);
      expect(await comment(57101, U.bob)).toBeNull();
    });

    it('two seats: say which', async () => {
      const both = await call('ann', 'PUT', '/games/577/comment', { text: 'which?' });
      expect(both.statusCode).toBe(400);
      expect(both.json().error).toBe('seat_required');
      expect((await call('ann', 'PUT', '/games/577/comment', { seat: 57703, text: 'second seat' })).json()).toEqual({ seatId: 57703 });
      expect(await comment(57703, U.ann)).toBe('second seat');
      expect((await call('ann', 'PUT', '/games/577/comment', { seat: 57702, text: 'not mine' })).json().error).toBe('not_your_game');
    });

    it('refuses games you never played, games not started, unknown games', async () => {
      const out = await call('out', 'PUT', '/games/570/comment', { text: 'hi' });
      expect(out.statusCode).toBe(403);
      expect(out.json().error).toBe('not_your_game');
      const early = await call('ann', 'PUT', '/games/573/comment', { text: 'hi' });
      expect(early.statusCode).toBe(409);
      expect(early.json().error).toBe('game_in_signup');
      expect((await call('ann', 'PUT', '/games/99999/comment', { text: 'hi' })).statusCode).toBe(404);
      expect((await call('ann', 'PUT', '/games/570/comment', { text: 'x'.repeat(2001) })).statusCode).toBe(400);
    });

    it("a moderator's own comment, only on games they moderated", async () => {
      expect((await call('mod', 'PUT', '/games/571/moderator-comment', { text: '<i>tough</i> one' })).statusCode).toBe(200);
      const [row] = await rootQuery<{ comment: string }>('SELECT comment FROM Moderators WHERE user_id = ? AND game_id = 571', [U.mod]);
      expect(row!.comment).toBe('<i>tough</i> one');
      const not = await call('ann', 'PUT', '/games/570/moderator-comment', { text: 'hi' });
      expect(not.statusCode).toBe(403);
      expect(not.json().error).toBe('not_moderator');
    });
  });

  it('ranks: every player and moderator, as the views rank them', async () => {
    const r = (await (await call('guest', 'GET', '/ranks')).json()) as Ranks;
    const ann = r.played.find((p) => p.id === U.ann)!;
    const [row] = await rootQuery<{ games_played: number; rank: number }>('SELECT games_played, `rank` FROM Users_game_ranks WHERE user_id = ?', [U.ann]);
    expect(ann).toEqual({ id: U.ann, name: 'PlAnn', games: Number(row!.games_played), rank: Number(row!.rank) });
    expect(r.moderated.some((m) => m.id === U.mod)).toBe(true);
    expect(r.moderated.some((m) => m.id === 306)).toBe(false);
    for (const list of [r.played, r.moderated]) {
      for (let i = 1; i < list.length; i++) expect(list[i]!.rank).toBeGreaterThanOrEqual(list[i - 1]!.rank);
    }
  });

  it('the Wolfy Awards: by year, players before games', async () => {
    const awards = await json<WolfyAward[]>('out', '/wolfys');
    const mine = awards.filter((a) => a.player?.id === U.ann || a.game?.id === 570);
    expect(mine).toEqual([
      { year: 2025, award: 'Best', post: 57001, player: { id: U.ann, name: 'PlAnn' }, game: null },
      { year: 2026, award: 'Best', post: 57002, player: null, game: { id: 570, number: 9570, title: 'Pl first', threadId: 1570, moderators: [{ id: U.mod, name: 'PlMod' }] } },
    ]);
    for (let i = 1; i < awards.length; i++) expect(awards[i]!.year).toBeGreaterThanOrEqual(awards[i - 1]!.year);
  });

  it('Wolf of the Week: the list, and staff add one', async () => {
    const res = await call('staff', 'POST', '/wotw', { player: U.cara, num: 9100, startDate: '2026-01-05', threadId: 591000 });
    expect(res.statusCode, res.body).toBe(200);
    const weeks = await json<WotwWeek[]>('out', '/wotw');
    expect(weeks.find((w) => w.num === 9100)).toMatchObject({ player: { id: U.cara, name: 'PlCara' }, threadId: 591000, startDate: '2026-01-05' });
    expect(weeks.map((w) => w.num).slice(0, 3)).toEqual([...weeks.map((w) => w.num)].sort((a, b) => b - a).slice(0, 3));
    const nobody = await call('admin', 'POST', '/wotw', { player: 99999, num: 9101, startDate: null, threadId: 591001 });
    expect(nobody.statusCode).toBe(404);
    expect(nobody.json().error).toBe('player_not_found');
    expect((await call('admin', 'POST', '/wotw', { player: U.cara, num: 0, startDate: null, threadId: 1 })).statusCode).toBe(400);
  });

  describe('your password', () => {
    const NEW = 'a brand new password';

    it('checks the rules first, then the current password', async () => {
      const short = await call('pass', 'PUT', '/me/password', { current: 'wrong', new: 'short' });
      expect(short.statusCode).toBe(400);
      expect(short.json().error).toBe('bad_password');
      const wrong = await call('pass', 'PUT', '/me/password', { current: 'not it at all', new: NEW });
      expect(wrong.statusCode).toBe(403);
      expect(wrong.json().error).toBe('wrong_password');
      const [fails] = await rootQuery<{ n: number }>("SELECT COUNT(*) AS n FROM Auth_attempts WHERE kind = 'login_fail' AND name = 'PlPass'");
      expect(Number(fails!.n)).toBeGreaterThan(0);
    });

    it('changes it, keeps this browser logged in and logs out the others', async () => {
      const other = await login(U.pass);
      const res = await call('pass', 'PUT', '/me/password', { current: PW, new: NEW });
      expect(res.statusCode, res.body).toBe(200);
      const fresh = cookieFrom(res);
      expect((await call('pass', 'GET', '/players/1078', undefined, fresh)).statusCode).toBe(200);
      expect((await call('pass', 'GET', '/players/1078', undefined, other)).statusCode).toBe(401);
      expect((await call('pass', 'GET', '/players/1078', undefined, cookies.get('pass'))).statusCode).toBe(401);
      await login(U.pass, NEW);
    });
  });
});
