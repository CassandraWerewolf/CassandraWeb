// The front page, game lists, sign-ups, my games, active people and search
// (step 5.2) through the real HTTP app, real logins and the real procedures,
// on the test data only (fixtures.sql: users 1030-1037, games 540-551).
//
// The test database holds other tests' games too, so each check looks at
// games 540-551 (and the names 'List…') and their order among themselves.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { AUTH_COOKIE } from '../../src/auth/tokens.ts';
import { callProc, ProcRefusal } from '../../src/db/callProc.ts';
import { php } from '../support/php-reference.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';
import { PW } from './login-users.ts';

useCallProc();

const U = { mod: 1030, player: 1031, first: 1032, second: 1033, dead: 1034, blocked: 1035 } as const;
type Who = keyof typeof U | 'out';
const NAMES: Record<number, string> = {
  1030: 'ListMod',
  1031: 'ListPlayer',
  1032: 'ListFirst',
  1033: 'ListSecond',
  1034: 'ListDead',
  1035: 'ListBlocked',
};
const JS = { 'x-cassy-request': '1', 'sec-fetch-site': 'same-origin' };
const ours = (id: number) => id >= 540 && id <= 551;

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

/** Logged in while allowed, then blocked: the request logs it out. */
async function blockedCookie(): Promise<string> {
  await rootQuery('UPDATE Users SET level = 3 WHERE id = ?', [U.blocked]);
  const cookie = await login(U.blocked);
  await rootQuery('UPDATE Users SET level = 0 WHERE id = ?', [U.blocked]);
  return cookie;
}

async function get(who: Who | 'blockedNow', url: string) {
  const cookie = who === 'out' ? undefined : who === 'blockedNow' ? await blockedCookie() : cookies.get(who);
  return app.inject({ method: 'GET', url: `/api${url}`, headers: cookie ? { cookie } : {} });
}

async function json<T>(who: Who, url: string): Promise<T> {
  const res = await get(who, url);
  expect(res.statusCode, `${who} GET ${url}: ${res.body}`).toBe(200);
  return res.json() as T;
}

interface Item {
  id: number;
}

describe.runIf(withFixtures)('the 5.2 lists', () => {
  beforeAll(async () => {
    await rootQuery('UPDATE Users SET password = ? WHERE id BETWEEN 1030 AND 1035', [php.bcrypt_y.hash]);
    for (const who of ['mod', 'player', 'first', 'second', 'dead'] as const) cookies.set(who, await login(U[who]));
  });

  describe('who may call', () => {
    const LOGIN = ['/front/markers', '/games?type=all', '/signups', '/games/mine', '/me/games'];
    const PUBLIC = ['/front', '/active', '/search/players?q=List', '/search/games?q=List'];

    it.each(LOGIN)('%s: 401 logged out and blocked, 200 logged in', async (url) => {
      expect((await get('out', url)).statusCode).toBe(401);
      const blocked = await get('blockedNow', url);
      expect(blocked.statusCode).toBe(401);
      expect(blocked.json().error).toBe('blocked');
      expect((await get('player', url)).statusCode).toBe(200);
    });

    it.each(PUBLIC)('%s: 200 for everyone, blocked included (as a guest)', async (url) => {
      expect((await get('out', url)).statusCode).toBe(200);
      expect((await get('blockedNow', url)).statusCode).toBe(200);
      expect((await get('player', url)).statusCode).toBe(200);
    });
  });

  describe('the front page', () => {
    interface FrontAnswer {
      inProgressFast: (Item & Record<string, unknown>)[];
      inProgressStandard: (Item & Record<string, unknown>)[];
      recentlyEnded: Item[];
      signupStandard: (Item & Record<string, unknown>)[];
      signupFast: Item[];
      signupWhenFull: Item[];
    }

    it('puts each game in its panel, with its times and moderators', async () => {
      const f = await json<FrontAnswer>('out', '/front');
      expect(f.inProgressFast.filter((g) => ours(g.id)).map((g) => g.id)).toEqual([540]);
      expect(f.inProgressStandard.filter((g) => ours(g.id)).map((g) => g.id)).toEqual([541]);
      // The latest ends first; 548 has no number, so it isn't listed.
      expect(f.recentlyEnded.slice(0, 4).map((g) => g.id)).toEqual([544, 545, 546, 547]);
      expect(f.recentlyEnded.length).toBeLessThanOrEqual(10);
      expect(f.inProgressFast.find((g) => g.id === 540)).toMatchObject({
        number: 9540, dayMinutes: 30, nightMinutes: 15, dusk: null, phase: 'day', day: 2, complex: 'Low',
      });
      expect(f.inProgressStandard.find((g) => g.id === 541)).toEqual({
        id: 541, number: 9541, threadId: 1541, title: 'List standard running', complex: 'High', phase: 'night', day: 3,
        dusk: '18:00', dawn: '10:00', dayMinutes: null, nightMinutes: null, moderators: [{ id: 1030, name: 'ListMod' }],
        winner: null,
      });
      expect(f.signupStandard.find((g) => g.id === 549)).toMatchObject({ players: 1, maxPlayers: 12, whenFull: false, automod: false });
    });

    it('counts each winner once, on the right side (now on the Fun Stats page)', async () => {
      const { counts } = await json<{ counts: Record<'all' | 'evil' | 'good' | 'other' | 'inProgress', number> }>('player', '/stats');
      const n = async (type: string) => (await json<Item[]>('player', `/games?type=${type}`)).length;
      expect(counts.evil).toBe(await n('evil'));
      expect(counts.good).toBe(await n('good'));
      expect(counts.other).toBe(await n('other'));
      const running = await json<{ id: number; number: number | null }[]>('player', '/games?type=in_progress');
      expect(counts.inProgress).toBe(running.filter((g) => g.number).length);
    });

    it('names the winner of each ended game', async () => {
      const f = await json<{ recentlyEnded: { id: number; winner: string | null }[] }>('out', '/front');
      expect(f.recentlyEnded.slice(0, 4).map((g) => g.winner)).toEqual(['Evil', 'Good', 'Other', 'Good']);
    });

    it('no longer sends the game counts (Todd, 2026-12-24: they moved to Fun Stats)', async () => {
      expect(await json<Record<string, unknown>>('out', '/front')).not.toHaveProperty('counts');
    });

    it('is the same for everyone', async () => {
      const out = await get('out', '/front');
      const player = await get('player', '/front');
      expect(player.json()).toEqual(out.json());
    });
  });

  describe('your markers', () => {
    type Marker = { gameId: number; signedUp: boolean; newChat: boolean; needsReplacement: boolean; result: string | null };
    const byGame = (list: Marker[]) => Object.fromEntries(list.filter((m) => ours(m.gameId)).map((m) => [m.gameId, m]));

    it('marks your games, unread chat by read pointer (a sub-thread marks its main game), and replacements', async () => {
      const m = byGame(await json<Marker[]>('player', '/front/markers'));
      expect(m[540]).toEqual({ gameId: 540, signedUp: true, newChat: false, needsReplacement: false, result: null });
      expect(m[541]).toEqual({ gameId: 541, signedUp: true, newChat: true, needsReplacement: true, result: null });
      expect(m[544]?.signedUp).toBe(true);
      expect(m[545]?.signedUp).toBe(true);
      expect(m[549]?.signedUp).toBe(true);
      expect(m[546]).toBeUndefined();
      expect(m[543]).toBeUndefined();
    });

    it("marks a needed replacement for everyone, but not someone else's chat", async () => {
      const m = byGame(await json<Marker[]>('mod', '/front/markers'));
      expect(m[541]).toEqual({ gameId: 541, signedUp: true, newChat: false, needsReplacement: true, result: null });
    });

    it('gives your result in the 10 most recently ended: your seat against the winner, or Mod', async () => {
      const player = byGame(await json<Marker[]>('player', '/front/markers'));
      expect([player[544]?.result, player[545]?.result]).toEqual(['Won', 'Lost']);
      const mod = byGame(await json<Marker[]>('mod', '/front/markers'));
      expect([544, 545, 546, 547].map((id) => mod[id]?.result)).toEqual(['Mod', 'Mod', 'Mod', 'Mod']);
    });

    it("puts the override first, gives Other and Unknown, and a moderator's own seat over Mod", async () => {
      // ListFirst in 546 (an Other win), ListSecond in 547's seat with no side, ListMod in 547's Evil seat.
      await rootQuery(`INSERT INTO Players (seat_id, game_id, user_id, holder_number)
                       VALUES (54601,546,1032,1),(54702,547,1033,1),(54701,547,1030,1)`);
      await rootQuery("UPDATE Seats SET result_override = 'Won' WHERE id = 54501");
      try {
        expect(byGame(await json<Marker[]>('player', '/front/markers'))[545]?.result).toBe('Won');
        expect(byGame(await json<Marker[]>('first', '/front/markers'))[546]?.result).toBe('Other');
        expect(byGame(await json<Marker[]>('second', '/front/markers'))[547]?.result).toBe('Unknown');
        expect(byGame(await json<Marker[]>('mod', '/front/markers'))[547]?.result).toBe('Lost');
      } finally {
        await rootQuery('UPDATE Seats SET result_override = NULL WHERE id = 54501');
        await rootQuery('DELETE FROM Players WHERE seat_id IN (54601, 54701, 54702)');
      }
    });

    it('clears new chat once the rooms are read', async () => {
      await rootQuery('INSERT INTO Chat_reads (user_id, room_id, last_read_id) VALUES (1031,670,67001),(1031,671,67101)');
      try {
        expect(byGame(await json<Marker[]>('player', '/front/markers'))[541]?.newChat).toBe(false);
      } finally {
        await rootQuery('DELETE FROM Chat_reads WHERE user_id = 1031 AND room_id IN (670, 671)');
      }
    });
  });

  describe('the lists by type', () => {
    it.each([
      ['all', [543, 548, 540, 541, 544, 545, 546, 547]],
      ['evil', [548, 544]],
      ['good', [545, 547]],
      ['other', [546]],
      ['in_progress', [543, 540, 541]],
      ['missing_info', [547]],
    ])('%s', async (type, want) => {
      const list = await json<{ id: number; winner: string | null; status: string }[]>('player', `/games?type=${type}`);
      expect(list.filter((g) => ours(g.id)).map((g) => g.id)).toEqual(want);
    });

    it('sends no winner for a running game', async () => {
      const list = await json<{ id: number; winner: string | null }[]>('player', '/games?type=in_progress');
      expect(list.find((g) => g.id === 540)?.winner).toBeNull();
    });

    it('the procedure refuses an unknown type', async () => {
      await expect(callProc('player', 'games_list', ['secret'])).rejects.toThrow(ProcRefusal);
    });
  });

  describe('sign-ups', () => {
    type S = { id: number; iAmIn: boolean; signed: number; dusk: string | null; dawn: string | null; staleReason: string | null } & Record<string, unknown>;

    it('lists the game with you in it, its moderators and its first dusk and dawn', async () => {
      const s = (await json<S[]>('player', '/signups')).find((g) => g.id === 549)!;
      expect(s).toMatchObject({
        iAmIn: true, signed: 1, maxPlayers: 12, whenFull: false, speed: 'Standard', staleReason: null,
        dayMinutes: null, nightMinutes: null, moderators: [{ id: 1030, name: 'ListMod' }],
      });
      expect(s.dusk).toMatch(/^\d{4}-\d\d-\d\dT\d\d:00:00Z$/);
      expect(Date.parse(s.dawn!)).toBeGreaterThan(Date.parse(s.dusk!));
      expect((await json<S[]>('mod', '/signups')).find((g) => g.id === 549)?.iAmIn).toBe(false);
    });

    it('lists only games in Sign-up', async () => {
      const ids = (await json<S[]>('player', '/signups')).map((g) => g.id).filter(ours);
      expect(ids).toEqual([549]);
    });
  });

  describe('my games', () => {
    type G = { id: number; number: number | null; parentTitle: string | null; nextDeadline: string | null; orders: unknown };
    const mine = async (who: Who) => (await json<G[]>(who, '/games/mine')).filter((g) => ours(g.id));

    it('lists running games where you hold a living seat, sub-threads under their main game', async () => {
      const list = await mine('player');
      expect(list.map((g) => g.id)).toEqual([540, 541, 542]);
      const sub = list.find((g) => g.id === 542)!;
      expect(sub).toMatchObject({ number: 9541, parentTitle: 'List standard running' });
      // No times of its own: the main game's dawn.
      expect(sub.nextDeadline).not.toBeNull();
      expect(list.find((g) => g.id === 541)?.nextDeadline).not.toBeNull();
      // A Fast game that hasn't recorded its last phase change has no deadline.
      expect(list.find((g) => g.id === 540)?.nextDeadline).toBeNull();
      expect(list.every((g) => g.orders === null)).toBe(true);
    });

    it('leaves out a seat you were replaced in and a seat where you died', async () => {
      expect((await mine('first')).map((g) => g.id)).toEqual([]);
      expect((await mine('second')).map((g) => g.id)).toEqual([540]);
      expect((await mine('dead')).map((g) => g.id)).toEqual([541]);
    });
  });

  it('My Stuff: the games you moderate that have not started, Sign-up first', async () => {
    const list = await json<{ id: number; status: string }[]>('mod', '/me/games');
    expect(list.filter((g) => ours(g.id)).map((g) => [g.id, g.status])).toEqual([[549, 'Sign-up']]);
    expect((await json<Item[]>('player', '/me/games')).filter((g) => ours(g.id))).toEqual([]);
  });

  it('active people: current seat holders (the dead too), not replaced players; moderators', async () => {
    const a = await json<{ players: { name: string }[]; moderators: { name: string }[] }>('out', '/active');
    const players = a.players.map((p) => p.name).filter((n) => n.startsWith('List'));
    expect(players).toEqual(['ListDead', 'ListPlayer', 'ListSecond']);
    expect(a.moderators.map((p) => p.name).filter((n) => n.startsWith('List'))).toEqual(['ListMod']);
  });

  describe('search', () => {
    const players = async (q: string) =>
      (await json<{ name: string }[]>('out', `/search/players?q=${encodeURIComponent(q)}`)).map((p) => p.name);
    const games = async (q: string) =>
      (await json<{ id: number }[]>('out', `/search/games?q=${encodeURIComponent(q)}`)).map((g) => g.id);

    it('players: names from their start, any case, never blocked, % and _ taken literally', async () => {
      expect(await players('List_')).toEqual(['List_Under']);
      expect(await players('ListPct%')).toEqual(['ListPct%']);
      expect(await players('listp')).toEqual(['ListPct%', 'ListPlayer']);
      expect(await players('ListB')).toEqual([]);
      expect(await players('%')).toEqual([]);
      expect(await players('istPlayer')).toEqual([]);
      // Spaces inside count (names hold them); leading ones are dropped (no name starts with one).
      expect(await players('List ')).toEqual([]);
      expect(await players('  List_')).toEqual(['List_Under']);
    });

    it('players: at most 20', async () => {
      expect((await players('L')).length).toBeLessThanOrEqual(20);
    });

    it('games: the title anywhere or the number, newest first, never Canceled', async () => {
      expect(await games('9541')).toEqual([541]);
      expect(await games('sub talk')).toEqual([542]);
      expect(await games('List canceled')).toEqual([]);
      expect(await games('100%')).toEqual([]);
      const list = await games('list ');
      expect(list.filter(ours)).toEqual([549, 548, 547, 546, 545, 544, 543, 542, 541, 540]);
      expect(list).toEqual([...list].sort((a, b) => b - a));
      expect(list.length).toBeLessThanOrEqual(20);
    });
  });
});
