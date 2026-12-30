// The game page (step 5.3) through the real HTTP app, real logins and the
// real procedures, on the test data only (fixtures.sql: users 1050-1060,
// games 560-565, rooms 680-682). Who sees roles, aliases, the moderator's
// comments and the winner is checked per viewer and game state.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameChatRoom, GamePosts, GameSeat, GameSeats, GameSummary, GameTally, GameVotes, TimezoneChart } from 'cassy-shared/api';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = {
  mod: 1050, a: 1051, first: 1052, middle: 1053, now: 1054, out: 1055, staff: 1056, admin: 1057, blocked: 1058,
} as const;
type Who = Exclude<keyof typeof U, 'blocked'>;
const NAMES: Record<number, string> = {
  1050: 'PageMod', 1051: 'PageA', 1052: 'PageFirst', 1053: 'PageMiddle', 1054: 'PageNow', 1055: 'PageOut',
  1056: 'PageStaff', 1057: 'PageAdmin', 1058: 'PageBlocked',
};
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };

const app = buildApp({ logLevel: 'silent', trustProxy: false }, {
  live: null,
  refreshAvatar: async () => ({ result: 'unchanged', file: null }),
});
const cookies = new Map<Who, string>();
afterAll(() => app.close());

async function login(id: number): Promise<string> {
  const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: NAMES[id], password: PW, remember: false } });
  expect(res.statusCode, `login ${NAMES[id]}`).toBe(200);
  const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
  return `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`;
}

async function blockedCookie(): Promise<string> {
  await rootQuery('UPDATE Users SET level = 3 WHERE id = ?', [U.blocked]);
  const cookie = await login(U.blocked);
  await rootQuery('UPDATE Users SET level = 0 WHERE id = ?', [U.blocked]);
  return cookie;
}

async function get(who: Who | 'guest' | 'blockedNow', url: string) {
  const cookie = who === 'guest' ? undefined : who === 'blockedNow' ? await blockedCookie() : cookies.get(who);
  return app.inject({ method: 'GET', url: `/api${url}`, headers: cookie ? { cookie } : {} });
}

async function json<T>(who: Who, url: string): Promise<T> {
  const res = await get(who, url);
  expect(res.statusCode, `${who} GET ${url}: ${res.body}`).toBe(200);
  return res.json() as T;
}

/** A write as one of the test users (the JSON headers every non-GET needs). */
function call(method: 'PUT' | 'POST' | 'DELETE', url: string, who: Who, payload?: object) {
  return app.inject({ method, url: `/api${url}`, headers: { ...JS, cookie: cookies.get(who)! }, ...(payload === undefined ? {} : { payload }) });
}

const seatsOf = async (who: Who, game: number) => (await json<GameSeats>(who, `/games/${game}/seats`)).seats;
const seatById = (seats: GameSeat[], id: number) => seats.find((s) => s.seatId === id)!;

describe.runIf(withFixtures)('the 5.3 game page', () => {
  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 1050 AND 1058', [php.bcrypt_y.hash]);
    for (const who of Object.keys(U) as (keyof typeof U)[]) {
      if (who !== 'blocked') cookies.set(who, await login(U[who]));
    }
  });

  describe('who may call', () => {
    const URLS = ['/threads/1560', '/games/560', '/games/560/seats', '/games/560/votes', '/games/560/posts',
      '/games/560/timezones', '/timezones', '/games/560/chat/rooms'];

    it.each(URLS)('%s: 401 logged out and blocked, 200 logged in', async (url) => {
      expect((await get('guest', url)).statusCode).toBe(401);
      const blocked = await get('blockedNow', url);
      expect(blocked.statusCode).toBe(401);
      expect(blocked.json().error).toBe('blocked');
      for (const who of ['out', 'a', 'mod', 'staff', 'admin'] as const) {
        expect((await get(who, url)).statusCode, `${who} ${url}`).toBe(200);
      }
    });

    it.each(['/threads/99999999', '/games/99999', '/games/99999/seats', '/games/99999/votes', '/games/99999/posts',
      '/games/99999/timezones', '/games/99999/chat/rooms'])('%s: an unknown game is 404', async (url) => {
      const res = await get('out', url);
      expect(res.statusCode).toBe(404);
      expect(res.json().error).toBe('game_not_found');
    });
  });

  describe('the summary', () => {
    it('finds the game by its thread number: the answer is its summary', async () => {
      expect(await json('out', '/threads/1560')).toEqual(await json('out', '/games/560'));
    });

    it('shows a running game, its description cleaned', async () => {
      const g = await json<GameSummary>('out', '/games/560');
      expect(g).toMatchObject({
        id: 560, number: 9560, title: 'Page running', status: 'In Progress', effectiveStatus: 'In Progress',
        parent: null, threadId: 1560, phase: 'day', day: 1, startsWhenFull: false, speed: 'Standard',
        dusk: '18:00', dawn: '10:00', dayMinutes: null, nightMinutes: null, gameDays: ['mon', 'wed', 'fri'],
        maxPlayers: 12, complex: 'High', winner: null, autoVt: 'lhlv', voteByAlias: true, aliases: 'Private',
        seats: { total: 3, alive: 2 }, posts: 5, lastArticle: 560005, chatRooms: 2,
        moderators: [{ id: 1050, name: 'PageMod', posts: 0 }],
        subthreads: [{ id: 561, threadId: 1561, title: 'Page wolves talk' }], wolfys: [],
      });
      expect(g.description).toBe('Rules <a href="https://example.com/r">here</a>');
      // Last collected 30 minutes ago: due now.
      expect(Math.abs(Date.parse(g.nextScan ?? '') - Date.now())).toBeLessThan(120_000);
      expect(g.lastCollected).toMatch(/Z$/);
      expect(g.calendarEnd).toMatch(/Z$/);
      expect(g.you).toEqual({ canEdit: false, canClose: false, isParticipant: false, isCurrentPlayer: false,
        canUseChat: false, hasSeat: false, needToConfirm: false, canNote: false });
    });

    it('tells you about your own place', async () => {
      expect((await json<GameSummary>('a', '/games/560')).you).toMatchObject({ isParticipant: true, isCurrentPlayer: true, hasSeat: true, canNote: true });
      expect((await json<GameSummary>('a', '/games/564')).you).toMatchObject({ hasSeat: true, needToConfirm: true });
      expect((await json<GameSummary>('first', '/games/560')).you).toMatchObject({ isParticipant: true, hasSeat: false, canNote: false });
      expect((await json<GameSummary>('mod', '/games/560')).you).toMatchObject({ canEdit: true, hasSeat: false, canNote: true });
    });

    it('shows the winner once Finished, and the Wolfys', async () => {
      const g = await json<GameSummary>('out', '/games/562');
      expect(g).toMatchObject({ winner: 'Good', wolfys: [{ award: 'Best', year: 2026, post: 5620001 }], nextScan: null });
      expect(g.endDate).toBe('2026-02-01T06:00:00Z');
      expect(g.calendarEnd).toBe('2026-02-02T06:00:00Z');
    });

    it("shows a sub-thread's main game and status", async () => {
      expect(await json<GameSummary>('out', '/games/563')).toMatchObject({
        status: 'Sub-Thread', effectiveStatus: 'Finished', parent: { id: 562, title: 'Page finished', threadId: 1562 },
      });
    });

    it('gives Fast games their lengths', async () => {
      expect(await json<GameSummary>('out', '/games/564')).toMatchObject({ speed: 'Fast', dusk: null, dayMinutes: 90, nightMinutes: 45 });
    });
  });

  describe('the player table: who sees what', () => {
    it('gives each holder their own comment ("My Comments"), and nobody else\'s', async () => {
      const put = await call('PUT', '/games/560/comment', 'a', { text: 'I was so sure' });
      expect(put.statusCode, put.body).toBe(200);
      try {
        const mine = (await seatsOf('a', 560)).filter((x) => x.myComment !== null);
        expect(mine.map((x) => [x.mine, x.myComment])).toEqual([[true, 'I was so sure']]);
        for (const who of ['mod', 'out', 'admin'] as const) {
          expect((await seatsOf(who, 560)).every((x) => x.myComment === null), who).toBe(true);
        }
      } finally {
        await call('PUT', '/games/560/comment', 'a', { text: '' });
      }
    });

    it("hides a running game's roles, private aliases and comments from outsiders and staff", async () => {
      for (const who of ['out', 'staff', 'admin'] as const) {
        for (const s of await seatsOf(who, 560)) {
          expect(s, `${who} seat ${s.seatId}`).toMatchObject({ roleName: null, roleType: null, side: null, alias: null,
            aliasColor: null, modComment: null, resultOverride: null, automodRoleId: null, mine: false });
        }
      }
    });

    it('shows a player their own seat only', async () => {
      const seats = await seatsOf('a', 560);
      expect(seatById(seats, 56001)).toMatchObject({ mine: true, roleName: 'Seer', roleType: 'Villager', side: 'Good',
        alias: 'Wolf One', aliasColor: '#aa0000', modComment: null });
      expect(seatById(seats, 56002)).toMatchObject({ mine: false, roleName: null, alias: null });
    });

    it('shows every holder of a seat its role, the middle one too (decision b)', async () => {
      for (const who of ['first', 'middle', 'now'] as const) {
        expect(seatById(await seatsOf(who, 560), 56002), who).toMatchObject({ mine: true, roleName: 'Alpha', side: 'Evil', alias: 'Wolf Two' });
      }
    });

    it('shows the moderator everything, comments cleaned', async () => {
      const s = seatById(await seatsOf('mod', 560), 56001);
      expect(s).toMatchObject({ roleName: 'Seer', alias: 'Wolf One', modComment: 'watch her' });
    });

    it("shows everyone a Finished game's roles and secrets", async () => {
      expect(seatById(await seatsOf('out', 562), 56201)).toMatchObject({ roleName: 'Seer', side: 'Good', alias: 'Star',
        resultOverride: 'Lost', automodRoleId: 560, modComment: 'good game' });
    });

    it("keeps a sub-thread's roles private until its main game is Finished", async () => {
      // 561: the main game (560) is running: holders and editors only.
      expect(seatById(await seatsOf('out', 561), 56101)).toMatchObject({ roleName: null });
      expect(seatById(await seatsOf('now', 561), 56101)).toMatchObject({ roleName: 'Alpha' });
      expect(seatById(await seatsOf('mod', 561), 56101)).toMatchObject({ roleName: 'Alpha' });
      // 563: the main game (562) is Finished: everyone, as the main game's roles.
      expect(seatById(await seatsOf('out', 563), 56301)).toMatchObject({ roleName: 'Hidden', side: 'Evil' });
    });

    it('lists the holders in order, with post counts', async () => {
      const s = seatById(await seatsOf('out', 560), 56002);
      expect(s.holders).toEqual([
        { id: 1052, name: 'PageFirst', holderNumber: 1, period: null, number: null, posts: 0 },
        { id: 1053, name: 'PageMiddle', holderNumber: 2, period: 'Day', number: 1, posts: 0 },
        { id: 1054, name: 'PageNow', holderNumber: 3, period: 'Night', number: 1, posts: 1 },
      ]);
    });

    it('warns about missing players only for living seats past the limit', async () => {
      const seats = await seatsOf('out', 560);
      expect(seatById(seats, 56001).missing).toBe(true);
      expect(seatById(seats, 56002).missing).toBe(false);
      expect(seatById(seats, 56003)).toMatchObject({ missing: false, deathPhase: 'Day', deathDay: 1 });
    });

    it('lists the other posters', async () => {
      expect((await json<GameSeats>('out', '/games/560/seats')).otherPosters).toEqual([
        { id: 306, name: 'Cassandra Project', posts: 1 },
        { id: 1059, name: 'PageGuest', posts: 1 },
      ]);
    });
  });

  describe('the vote log', () => {
    it('shows the aliases in a game that votes by alias (decision a), and who is not voting', async () => {
      const { days } = await json<GameVotes>('out', '/games/560/votes');
      expect(days).toHaveLength(1);
      expect(days[0]!.votes.map((v) => [v.articleId, v.voter.name, v.votee?.name ?? v.misc, v.valid, v.edited])).toEqual([
        [560003, 'Wolf One', 'Wolf Two', true, false],
        [560004, 'Wolf Two', 'nightfall', true, false],
        [560005, 'PageGuest', 'Wolf One', false, true],
      ]);
      expect(days[0]!.notVoting.map((n) => n.name)).toEqual(['Wolf Three', 'Wolf Two']);
    });

    // Found 2026-12-25 (mobile 8.1): the user id beside an alias said who was behind it.
    it('leaves out user ids in a game voting by private alias, for all but its editors', async () => {
      const ids = (log: GameVotes) =>
        log.days.flatMap((d) => [...d.votes.flatMap((v) => [v.voter.id, v.votee?.id ?? null]), ...d.notVoting.map((n) => n.id)]);
      const tallyIds = (t: GameTally) =>
        t.days.flatMap((d) => [...d.lines.flatMap((l) => [l.id, ...l.votes.map((v) => v.id)]), ...d.notVoting.map((n) => n.id)]);
      for (const who of ['out', 'a', 'staff', 'admin'] as const) {
        expect(ids(await json<GameVotes>(who, '/games/560/votes')).every((id) => id === null), who).toBe(true);
        for (const by of ['votee', 'voter']) {
          const tally = await json<GameTally>(who, `/games/560/tally?by=${by}`);
          expect(tallyIds(tally).every((id) => id === null), `${who} by ${by}`).toBe(true);
        }
      }
      // The moderator knows who is behind each alias: the ids come through.
      expect(ids(await json<GameVotes>('mod', '/games/560/votes')).some((id) => id !== null)).toBe(true);
      const modTally = await json<GameTally>('mod', '/games/560/tally');
      expect(tallyIds(modTally).some((id) => id !== null)).toBe(true);
    });

    it('sends the ids once the game is Finished', async () => {
      await rootQuery("UPDATE Games SET status = 'Finished' WHERE id = 560");
      try {
        const log = await json<GameVotes>('out', '/games/560/votes');
        expect(log.days[0]!.votes[0]!.voter.id).not.toBeNull();
      } finally {
        await rootQuery("UPDATE Games SET status = 'In Progress' WHERE id = 560");
      }
    });

    it("is empty for a game without votes", async () => {
      expect(await json('out', '/games/562/votes')).toEqual({ days: [] });
    });
  });

  describe('the posts', () => {
    const ids = (p: GamePosts) => p.posts.map((x) => x.articleId);

    it("shows everyone's, the players' or one person's, cleaned", async () => {
      const all = await json<GamePosts>('out', '/games/560/posts');
      expect(ids(all)).toEqual([560001, 560002, 560003, 560004, 560005]);
      expect(all.next).toBeNull();
      expect(all.posts.map((p) => p.pregame)).toEqual([true, false, false, false, false]);
      expect(all.posts[3]!.html).toBe('<b>[vote nightfall]</b><a href="https://media.giphy.com/x.gif" target="_blank" rel="noopener noreferrer"><img src="/ext/media.giphy.com/x.gif.webp" alt="" loading="lazy"></a>');
      expect(all.posts[4]!.html).toBe('<p>just watching</p>');
      expect(ids(await json('out', '/games/560/posts?who=players'))).toEqual([560001, 560003, 560004, 560005]);
      expect(ids(await json('out', '/games/560/posts?who=1051'))).toEqual([560001, 560003]);
    });

    it('pages by article id', async () => {
      const first = await json<GamePosts>('out', '/games/560/posts?limit=2');
      expect([ids(first), first.next]).toEqual([[560001, 560002], 560002]);
      const second = await json<GamePosts>('out', '/games/560/posts?limit=2&after=560002');
      expect(ids(second)).toEqual([560003, 560004]);
    });
  });

  describe('the time zone chart', () => {
    it("lists the game's people, or everyone with a zone", async () => {
      const game = await json<TimezoneChart>('out', '/games/560/timezones');
      expect(game.zones.map((z) => z.zone)).toEqual(['S', 'R', 'A']);
      expect(game.people).toEqual([{ id: 1051, name: 'PageA', zone: 'R' }, { id: 1050, name: 'PageMod', zone: 'S' }]);
      const all = (await json<TimezoneChart>('out', '/timezones')).people.filter((p) => p.id >= 1050 && p.id <= 1060);
      expect(all.map((p) => p.id)).toEqual([1051, 1050, 1055]);
    });
  });

  describe('the chat rooms (chat archive)', () => {
    const rooms = async (who: Who, game: number) => json<GameChatRoom[]>(who, `/games/${game}/chat/rooms`);

    it('shows a running game only your rooms, without counts', async () => {
      expect(await rooms('a', 560)).toEqual([{ id: 680, name: 'Page town', member: true, messages: null, lastMessageAt: null }]);
      expect(await rooms('out', 560)).toEqual([]);
      expect(await rooms('first', 560)).toEqual([]);
      expect((await rooms('now', 560)).map((r) => r.id)).toEqual([681]);
    });

    it('shows the editors every room, with counts', async () => {
      const r = await rooms('mod', 560);
      expect(r.map((x) => [x.id, x.messages])).toEqual([[680, 1], [681, 2]]);
      expect(r[0]!.lastMessageAt).toMatch(/Z$/);
    });

    it('shows everyone every room once Finished', async () => {
      expect(await rooms('out', 562)).toEqual([
        { id: 682, name: 'Page old room', member: false, messages: 1, lastMessageAt: '2026-01-10T06:00:00Z' },
      ]);
    });
  });
});
