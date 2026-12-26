// Moderator tools, part two (step 5.5b), without a database: the BGG name
// check, the role shuffle, and how a seat change reaches the procedure. The
// rules themselves are tested on the database (test/db/api-seats.test.ts).
import { describe, expect, it } from 'vitest';
import { TEST_BGG_USER_AGENT } from '../setup-bgg-agent.ts';
import { bggUserCheck, userFromXml } from '../../src/bgg/user.ts';
import { seatChange, shuffled } from '../../src/games/seats.ts';

function fakeFetch(make: () => Response) {
  const seen: { url: string; headers: Record<string, string> }[] = [];
  const f = (async (url: URL, init?: RequestInit) => {
    seen.push({ url: String(url), headers: init?.headers as Record<string, string> });
    return make();
  }) as typeof fetch;
  return { f, seen };
}

describe('does BGG know a name', () => {
  it('reads the XML API answer, with the name as BGG spells it', () => {
    expect(userFromXml('<user id="123" name="Beowulf"><avatarlink value="N/A"/></user>')).toEqual({ kind: 'found', name: 'Beowulf' });
    expect(userFromXml('<user id="" name=""></user>')).toEqual({ kind: 'missing' });
    expect(userFromXml('<html>maintenance</html>')).toEqual({ kind: 'unknown' });
  });

  it('asks once, as Cassandra, with the token, the name in the address encoded', async () => {
    const { f, seen } = fakeFetch(() => new Response('<user id="9" name="Some One"/>'));
    expect(await bggUserCheck('some one&x', 'tok', { fetch: f })).toEqual({ kind: 'found', name: 'Some One' });
    expect(seen).toEqual([
      { url: 'https://boardgamegeek.com/xmlapi2/user?name=some%20one%26x', headers: { 'User-Agent': TEST_BGG_USER_AGENT, Authorization: 'Bearer tok' } },
    ]);
  });

  it('404 is no such user; anything else that fails is unknown; no token asks nothing', async () => {
    expect(await bggUserCheck('x', 'tok', { fetch: fakeFetch(() => new Response('', { status: 404 })).f })).toEqual({ kind: 'missing' });
    expect(await bggUserCheck('x', 'tok', { fetch: fakeFetch(() => new Response('', { status: 429 })).f })).toEqual({ kind: 'unknown' });
    const thrown = (async () => {
      throw new Error('down');
    }) as unknown as typeof fetch;
    expect(await bggUserCheck('x', 'tok', { fetch: thrown })).toEqual({ kind: 'unknown' });
    const { f, seen } = fakeFetch(() => new Response('<user id="9" name="x"/>'));
    expect(await bggUserCheck('x', null, { fetch: f })).toEqual({ kind: 'unknown' });
    expect(seen).toEqual([]);
  });
});

describe('the role shuffle', () => {
  it('keeps every role once and leaves the list it was given alone', () => {
    const roles = ['Seer', 'Wolf', 'Wolf', 'Villager', 'Doctor'];
    const out = shuffled(roles);
    expect([...out].sort()).toEqual([...roles].sort());
    expect(roles).toEqual(['Seer', 'Wolf', 'Wolf', 'Villager', 'Doctor']);
  });

  it('is Fisher–Yates: each pick chooses among the places not yet fixed', () => {
    const asked: number[] = [];
    const out = shuffled([1, 2, 3, 4], (max) => {
      asked.push(max);
      return 0;
    });
    expect(asked).toEqual([4, 3, 2]);
    expect(out).toEqual([2, 3, 4, 1]);
  });

  it('every order comes out about as often as every other', () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 24_000; i++) {
      const key = shuffled(['a', 'b', 'c', 'd']).join('');
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(24);
    for (const n of counts.values()) expect(n).toBeGreaterThan(800);
  });
});

describe('a seat change', () => {
  it('passes only the fields sent, null included, with the comment cleaned (as other comments: formatting and links stay, scripts go)', () => {
    expect(seatChange(7, { roleName: 'Seer', team: null })).toEqual({ seat: 7, roleName: 'Seer', team: null });
    expect(seatChange(7, { modComment: '<b>x</b><script>alert(1)</script><a href="https://a.b">l</a>' })).toEqual({
      seat: 7,
      modComment: '<b>x</b><a href="https://a.b">l</a>',
    });
    expect(seatChange(7, { modComment: '   ' })).toEqual({ seat: 7, modComment: null });
  });
});
