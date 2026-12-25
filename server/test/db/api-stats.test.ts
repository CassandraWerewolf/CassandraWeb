// Fun Statistics (step 5.4b) through the real HTTP app, real logins and the
// real procedures, on the test data only (fixtures.sql: users 1080-1085,
// games 580-593, rooms 690-693). Each stat is worked out over the whole test
// database, so each check looks only at these users and games.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Stats, StatResult, StatRow } from 'cassy-shared/api';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { callProc } from '../../src/db/callProc.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = { evil: 1080, last: 1081, first: 1082, alive: 1083, voted: 1084, reader: 1085 } as const;
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };
const STAT_IDS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 25, 26, 27, 28, 29, 31, 32, 33,
  34, 35, 36, 37, 38, 39, 40, 41];

const app = buildApp({ logLevel: 'silent', trustProxy: false }, {
  live: null,
  refreshAvatar: async () => ({ result: 'unchanged', file: null }),
});
let cookie = '';
afterAll(() => app.close());

async function get(url: string, withCookie = true) {
  return app.inject({ method: 'GET', url: `/api${url}`, headers: withCookie ? { cookie } : {} });
}

async function stat(id: number): Promise<StatResult> {
  const res = await get(`/stats/${id}?top=all`);
  expect(res.statusCode, `stat ${id}: ${res.body}`).toBe(200);
  return res.json() as StatResult;
}

const playerId = (row: StatRow, key = 'player') => (row[key] as { id: number }).id;
const gameId = (row: StatRow) => (row.game as { id: number }).id;
const ofPlayer = (s: StatResult, id: number, key = 'player') => s.rows.filter((r) => playerId(r, key) === id);
const ofGames = (s: StatResult, ids: number[]) => s.rows.filter((r) => ids.includes(gameId(r)));

describe.runIf(withFixtures)('the 5.4b Fun Statistics', () => {
  let refreshed: { stat_id: number; title: string; row_count: number }[] = [];

  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 1080 AND 1085', [php.bcrypt_y.hash]);
    const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: 'StReader', password: PW, remember: false } });
    expect(res.statusCode).toBe(200);
    const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
    cookie = `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`;
    // A stat that is no longer built (its procedure gone): the next run removes it.
    await rootQuery("INSERT INTO Stat_results (stat_id, title, columns_json, row_count, refreshed_at) VALUES (99, 'Gone', '[]', 1, '2020-01-01')");
    await rootQuery("INSERT INTO Stat_rows (stat_id, pos, data) VALUES (99, 1, '{}')");
    refreshed = (await callProc('jobs', 'stats_refresh')) as typeof refreshed;
  });

  describe('the refresh', () => {
    it('works out every stat and stores its rows in order', async () => {
      expect(refreshed.map((r) => r.stat_id)).toEqual(STAT_IDS);
      const stored = await rootQuery<{ stat_id: number; n: number; first: number; last: number }>(
        'SELECT stat_id, COUNT(*) AS n, MIN(pos) AS first, MAX(pos) AS last FROM Stat_rows GROUP BY stat_id',
      );
      const byId = new Map(stored.map((r) => [Number(r.stat_id), r]));
      for (const r of refreshed) {
        const s = byId.get(r.stat_id);
        expect(Number(s?.n ?? 0), `stat ${r.stat_id}`).toBe(Number(r.row_count));
        if (s) expect([Number(s.first), Number(s.last)]).toEqual([1, Number(s.n)]);
      }
    });

    it('removes a stat that is no longer built', async () => {
      expect(await rootQuery('SELECT stat_id FROM Stat_results WHERE stat_id = 99')).toEqual([]);
      expect(await rootQuery('SELECT stat_id FROM Stat_rows WHERE stat_id = 99')).toEqual([]);
    });

    it('gives the same answer twice', async () => {
      const again = (await callProc('jobs', 'stats_refresh')) as typeof refreshed;
      expect(again.map((r) => [r.stat_id, Number(r.row_count)])).toEqual(refreshed.map((r) => [r.stat_id, Number(r.row_count)]));
    });

    it('says "day killed", never "lynch", in every title and column', async () => {
      const rows = await rootQuery<{ title: string; columns_json: string }>('SELECT title, columns_json FROM Stat_results');
      expect(rows).toHaveLength(STAT_IDS.length);
      for (const r of rows) expect(`${r.title} ${r.columns_json}`).not.toMatch(/lynch/i);
    });
  });

  describe('who may read', () => {
    it('needs a login', async () => {
      expect((await get('/stats', false)).statusCode).toBe(401);
      expect((await get('/stats/1', false)).statusCode).toBe(401);
    });

    it('lists every stat by title, with the game counts', async () => {
      const s = (await get('/stats')).json() as Stats;
      expect(s.stats.map((x) => x.id).sort((a, b) => a - b)).toEqual(STAT_IDS);
      const titles = s.stats.map((x) => x.title);
      expect(titles).toEqual([...titles].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' })));
      expect(s.stats.find((x) => x.id === 13)).toMatchObject({ title: 'Players by Evil Win Percentage [5 won min] (Largest)' });
      expect(s.stats[0]!.refreshedAt).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/);
      expect(Object.keys(s.counts).sort()).toEqual(['all', 'evil', 'good', 'inProgress', 'other']);
    });

    it('top: 10 by default, then 25, 50 or all', async () => {
      const id = [...refreshed].sort((a, b) => Number(b.row_count) - Number(a.row_count))[0]!.stat_id;
      const ten = (await get(`/stats/${id}`)).json() as StatResult;
      expect(ten.rowCount).toBeGreaterThan(10);
      expect(ten.rows).toHaveLength(10);
      expect(((await get(`/stats/${id}?top=25`)).json() as StatResult).rows).toHaveLength(Math.min(25, ten.rowCount));
      expect(((await get(`/stats/${id}?top=50`)).json() as StatResult).rows).toHaveLength(Math.min(50, ten.rowCount));
      const all = (await get(`/stats/${id}?top=all`)).json() as StatResult;
      expect(all.rows).toHaveLength(all.rowCount);
      expect(all.rows.slice(0, 10)).toEqual(ten.rows);
    });

    it.each(['/stats/5?top=7', '/stats/5?top=All', '/stats/5?limit=10', '/stats/0', '/stats/x'])('%s: 400', async (url) => {
      const res = await get(url);
      expect(res.statusCode).toBe(400);
      expect(res.json().error).toBe('bad_request');
    });

    it.each([23, 30, 999])('stat %i: 404', async (id) => {
      const res = await get(`/stats/${id}`);
      expect(res.statusCode).toBe(404);
      expect(res.json().error).toBe('stat_not_found');
    });

    it('sends players as {id, name} and games as {id, number, title, threadId}', async () => {
      const s = await stat(39);
      expect(s.columns).toEqual([
        { key: 'player', label: 'Player', kind: 'player' },
        { key: 'game', label: 'Game', kind: 'game' },
        { key: 'day', label: 'Day', kind: 'int' },
        { key: 'votes', label: 'Votes', kind: 'int' },
      ]);
      expect(ofPlayer(s, U.voted).find((r) => gameId(r) === 580)).toEqual({
        player: { id: U.voted, name: 'StVoted' },
        game: { id: 580, number: 9580, title: 'St game 1', threadId: 1580 },
        day: 2,
        votes: 4,
      });
    });
  });

  describe('results count only Finished games', () => {
    it("a running game's early winner, and its sub-thread's, don't count (stats 9, 13)", async () => {
      for (const id of [9, 13]) {
        expect(ofPlayer(await stat(id), U.evil), `stat ${id}`).toEqual([
          { player: { id: U.evil, name: 'StEvil' }, games: 10, percentage: 100 },
        ]);
      }
    });

    it('a weighted rating, and the losses (stats 35, 10)', async () => {
      expect(ofPlayer(await stat(10), U.last)).toEqual([{ player: { id: U.last, name: 'StLast' }, games: 10, percentage: 100 }]);
      expect(ofPlayer(await stat(35), U.alive)).toEqual([
        { player: { id: U.alive, name: 'StAlive' }, wins: 0, percentage: 0, rating: 0 },
      ]);
    });

    it('roles count in Finished games only (stat 12)', async () => {
      expect(ofPlayer(await stat(12), U.evil).map((r) => r.times)).toEqual([10]);
    });
  });

  describe('deaths count for the player holding the seat then', () => {
    it('stat 19: the replacement who was day killed, not the first player', async () => {
      const s = await stat(19);
      expect(ofPlayer(s, U.last)).toEqual([{ player: { id: U.last, name: 'StLast' }, killed: 10, percentage: 100 }]);
      expect(ofPlayer(s, U.first)).toEqual([]);
    });

    it('stat 36: a seat with no death recorded is not a day kill', async () => {
      const s = await stat(36);
      const pick = (id: number) => ofPlayer(s, id).map((r) => [r.good, r.killed, r.percentage]);
      expect(pick(U.last)).toEqual([[10, 10, 100]]);
      expect(pick(U.first)).toEqual([[10, 0, 0]]);
      expect(pick(U.alive)).toEqual([[10, 0, 0]]);
    });

    it('stats 15 and 16: who took a seat over, and who handed it on', async () => {
      expect(ofPlayer(await stat(15), U.last).map((r) => r.times)).toEqual([10]);
      expect(ofPlayer(await stat(16), U.first).map((r) => r.times)).toEqual([10]);
      expect(ofPlayer(await stat(16), U.last)).toEqual([]);
      expect(ofPlayer(await stat(28), U.first)).toEqual([]);
      expect(ofPlayer(await stat(28), U.evil)).toHaveLength(1);
    });
  });

  describe('chat counts only Finished games (decision 5.4 a)', () => {
    it("a running game's rooms and its sub-thread's are left out; a Finished game's sub-thread counts", async () => {
      expect(ofPlayer(await stat(25), U.evil).map((r) => r.messages)).toEqual([3]);
      const rooms = ofGames(await stat(24), [580, 590, 591, 592]).map((r) => [gameId(r), r.chat, r.messages]);
      expect(rooms).toEqual([[580, 'St finished', 2], [592, 'St finished talk', 1]]);
      expect(ofGames(await stat(32), [580, 590, 591, 592]).map((r) => [gameId(r), r.rooms])).toEqual([[580, 1], [592, 1]]);
      expect(ofGames(await stat(33), [580, 590, 591, 592]).map((r) => [gameId(r), r.messages])).toEqual([[580, 2], [592, 1]]);
    });
  });

  describe('votes', () => {
    it("leave out a running game with private aliases, and votes taken back (stats 39, 40)", async () => {
      expect(ofPlayer(await stat(39), U.voted).map((r) => [gameId(r), r.day, r.votes])).toEqual([[580, 2, 4], [593, 1, 2]]);
      expect(ofPlayer(await stat(40), U.voted).map((r) => [gameId(r), r.votes])).toEqual([[580, 4], [593, 2]]);
    });
  });

  describe('order', () => {
    // Each stat's main column and its direction, as its title says.
    const MAIN: Record<number, [string, 'up' | 'down']> = {
      1: ['posts', 'down'], 2: ['players', 'down'], 3: ['players', 'up'], 4: ['posts', 'up'], 5: ['posts', 'down'],
      6: ['rank', 'up'], 7: ['rank', 'up'], 8: ['posts', 'down'], 9: ['percentage', 'down'], 10: ['percentage', 'down'],
      11: ['times', 'down'], 12: ['times', 'down'], 13: ['percentage', 'down'], 14: ['percentage', 'down'],
      15: ['times', 'down'], 16: ['times', 'down'], 17: ['average', 'down'], 18: ['average', 'up'],
      19: ['percentage', 'down'], 20: ['percentage', 'down'], 21: ['perDay', 'down'], 22: ['perDay', 'down'],
      24: ['messages', 'down'], 25: ['messages', 'down'], 26: ['average', 'down'], 27: ['average', 'up'], 28: ['rank', 'up'],
      29: ['average', 'down'], 31: ['average', 'down'], 32: ['rooms', 'down'], 33: ['messages', 'down'],
      34: ['rating', 'down'], 35: ['rating', 'down'], 36: ['percentage', 'up'], 37: ['percentage', 'down'],
      38: ['goodness', 'down'], 39: ['votes', 'down'], 40: ['votes', 'down'], 41: ['games', 'down'],
    };

    it.each(STAT_IDS)('stat %i: every row, sorted by its main column', async (id) => {
      const s = await stat(id);
      expect(s.rows).toHaveLength(s.rowCount);
      const [key, way] = MAIN[id]!;
      expect(s.columns.map((c) => c.key)).toContain(key);
      const values = s.rows.map((r) => r[key] as number);
      for (let i = 1; i < values.length; i++) {
        if (way === 'up') expect(values[i]!, `stat ${id} row ${i + 1}`).toBeGreaterThanOrEqual(values[i - 1]!);
        else expect(values[i]!, `stat ${id} row ${i + 1}`).toBeLessThanOrEqual(values[i - 1]!);
      }
    });

    it('ties are broken the same way every time (game, then name)', async () => {
      const s = await stat(2);
      const ours = ofGames(s, [580, 581, 582, 583, 584, 585, 586, 587, 588, 589]).map(gameId);
      expect(ours).toEqual([580, 581, 582, 583, 584, 585, 586, 587, 588, 589]);
    });
  });
});
