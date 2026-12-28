// The tally (phase 6, step 3) against the database: procedures tally_rows and
// tally_game, the tally page through the HTTP app, the card tally and
// Cassandra's post. Test data: game 2005 (fixtures.sql, the jobs section):
// votes by alias, one alias blank, a seat handed over, a seat dead before Day 1.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { GameTally } from 'cassy-shared/api';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { callProc } from '../../src/db/callProc.ts';
import { cardTally } from '../../src/games/tally.ts';
import { tallyPost } from '../../src/votes/tallyData.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };

describe.runIf(withFixtures)('the tally', () => {
  const app = buildApp({ logLevel: 'silent', trustProxy: false }, {
    live: null,
    refreshAvatar: async () => ({ result: 'unchanged', file: null }),
  });
  let cookie = '';

  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id = 2015', [php.bcrypt_y.hash]);
    const res = await app.inject({ method: 'POST', url: '/api/login', headers: JS, payload: { name: 'Jt Gus', password: PW, remember: false } });
    expect(res.statusCode).toBe(200);
    const line = ([] as string[]).concat(res.headers['set-cookie'] as string | string[]).find((c) => c.startsWith(`${AUTH_COOKIE}=`));
    cookie = `${AUTH_COOKIE}=${line!.slice(AUTH_COOKIE.length + 1).split(';')[0]}`;
  });
  afterAll(async () => {
    await app.close();
    await rootQuery("UPDATE Users SET password = 'none' WHERE id = 2015");
  });

  const get = (url: string) => app.inject({ method: 'GET', url: `/api${url}`, headers: { cookie } });

  it('tally_rows names votes by alias; a blank alias falls back to the name; a replacement takes the seat alias', async () => {
    const rows = await callProc<{ day: number; vote_count: number; voter: string; voter_rank: number; votee: string | null; misc: string | null }>(
      'guest',
      'tally_rows',
      [2005, 1],
    );
    expect(rows.map((r) => [r.vote_count, r.voter, r.voter_rank, r.votee, r.misc])).toEqual([
      [1, 'Wolfish', 4, 'Jt Ben', ''],
      [2, 'Jt Ben', 3, 'Crow', ''],
      [3, 'Dove', 2, 'Crow', ''],
      [4, 'Wolfish', 4, 'Crow', ''],
      [5, 'Crow', 1, null, 'nightfall'],
    ]);
    expect((await callProc('guest', 'tally_rows', [2005, null])).length).toBe(6);
  });

  it('tally_game: living and seats, the times, and who is not voting today', async () => {
    const [g] = await callProc('jobs', 'tally_game', [2005]);
    expect(g).toMatchObject({ day: 2, phase: 'day', auto_vt: 'lhv', lynch_time: '19:00:00', na_deadline: null, living: 5, seats: 6 });
    const nv = typeof g!.not_voting === 'string' ? JSON.parse(g!.not_voting as string) : g!.not_voting;
    expect(nv).toEqual([
      { id: 2010, name: 'Crow' },
      { id: 2012, name: 'Dove' },
      { id: 2015, name: 'Gull' },
      { id: 2008, name: 'Wolfish' },
    ]);
    expect(await callProc('jobs', 'tally_game', [9999])).toEqual([]);
  });

  it('GET /api/games/:id/tally, by votee: newest day first, most votes first, ties by lhv', async () => {
    const res = await get('/games/2005/tally');
    expect(res.statusCode, res.body).toBe(200);
    const t = res.json() as GameTally;
    expect(t.by).toBe('votee');
    expect(t.tieBreak).toBe('lhv');
    expect(t.days.map((d) => d.day)).toEqual([2, 1]);
    const day1 = t.days[1]!;
    // Game 2005 votes by alias and its aliases aren't public: a player gets no user ids
    // (game_vote_ids_hidden), only the names and which lines are players.
    expect(day1.lines).toEqual([
      {
        id: null,
        isPlayer: true,
        name: 'Crow',
        count: 3,
        votes: [
          { id: null, isPlayer: true, name: 'Jt Ben', voteNumber: 2, unvoted: false, nightfall: false },
          { id: null, isPlayer: true, name: 'Dove', voteNumber: 3, unvoted: false, nightfall: false },
          { id: null, isPlayer: true, name: 'Wolfish', voteNumber: 4, unvoted: false, nightfall: true },
        ],
      },
      { id: null, isPlayer: false, name: 'nightfall', count: 1, votes: [{ id: null, isPlayer: true, name: 'Crow', voteNumber: 5, unvoted: false, nightfall: false }] },
      { id: null, isPlayer: true, name: 'Jt Ben', count: 0, votes: [{ id: null, isPlayer: true, name: 'Wolfish', voteNumber: 1, unvoted: true, nightfall: false }] },
    ]);
    expect(day1.notVoting).toEqual([{ id: null, name: 'Gull' }]);
  });

  it('GET /api/games/:id/tally?by=voter: voters in name order, every vote counted', async () => {
    const t = (await get('/games/2005/tally?by=voter')).json() as GameTally;
    expect(t.days[1]!.lines.map((l) => [l.name, l.count, l.votes.map((v) => v.name)])).toEqual([
      ['Crow', 1, ['nightfall']],
      ['Dove', 1, ['Crow']],
      ['Jt Ben', 1, ['Crow']],
      ['Wolfish', 2, ['Jt Ben', 'Crow']],
    ]);
    expect((await get('/games/2005/tally?by=nobody')).statusCode).toBe(400);
    expect((await get('/games/9999/tally')).statusCode).toBe(404);
  });

  it('the card tally: the current day by votee, your own line marked (by id, so under an alias too)', async () => {
    const line = { id: 2008, isPlayer: true, name: 'Wolfish', count: 1, votes: [{ id: 2009, isPlayer: true, name: 'Jt Ben', voteNumber: 1, unvoted: false, nightfall: false }] };
    expect(await cardTally('player', 2005, 'lhv', 2, 2008)).toEqual({ day: 2, tieBreak: 'lhv', lines: [{ ...line, mine: true }] });
    expect(await cardTally('player', 2005, 'lhv', 2, 2009)).toEqual({ day: 2, tieBreak: 'lhv', lines: [{ ...line, mine: false }] });
    expect(await cardTally('player', 2005, 'No', 2, 2008)).toBeNull();
    expect(await cardTally('player', 2005, 'lhv', 0, 2008)).toBeNull();
  });

  it("Cassandra's post for the current day", async () => {
    expect(await tallyPost(2005)).toBe(
      '[color=darkblue][b]VOTE TALLY[/b]\n\nPlayer (5/6) - # - Voted by\n\n' +
        '[b]Wolfish[/b] - 1 - Jt Ben(1)\n' +
        '\nNot Voting: Crow, Dove, Gull, Wolfish\n' +
        "\n\nNightfall votes are denoted by an '*' after the player's name.\n\n" +
        'Your Moderator has chosen to use the [b]Longest Held Vote[/b] method for a tiebreaker - This is just for Cassandra system, and there may be a different tiebreaker specified by your Moderator in the ruleset.\n' +
        '\nDusk is at [b] 7:00 PM BGG [/b]' +
        '[/color]' +
        '\n---------------------\n\n' +
        'g{[b]INVERTED TALLY[/b]\n\nVoter - # - Voted on\n\n' +
        '[b]Jt Ben[/b] - 1 - Wolfish(1)\n' +
        '\nNot Voting: Crow, Dove, Gull, Wolfish\n}g',
    );
  });

  it('votes_tally_posted clears the flag', async () => {
    await rootQuery('UPDATE Games SET updated_tally = 1 WHERE id = 2005');
    await callProc('jobs', 'votes_tally_posted', [2005]);
    expect(await rootQuery('SELECT updated_tally FROM Games WHERE id = 2005')).toEqual([{ updated_tally: 0 }]);
  });
});
