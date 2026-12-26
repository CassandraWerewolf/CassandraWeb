// Moderator tools, part one (step 5.5a), without a database: how the API's
// values become the database's (UTC to BGG time, clock times, lengths), and
// the BGG thread check. The rules themselves are tested on the database
// (test/db/moderation.test.ts).
import { describe, expect, it } from 'vitest';
import { TEST_BGG_USER_AGENT } from '../setup-bgg-agent.ts';
import { bggThreadExists, threadFromXml } from '../../src/bgg/thread.ts';
import { dbClock, dbDateTime, dbLength, deadlineParams } from '../../src/games/moderation.ts';

describe('values for the database', () => {
  it('UTC times become BGG time (US Central), daylight saving included', () => {
    expect(dbDateTime('2027-01-05T00:00:00Z')).toBe('2027-01-04 18:00:00');
    expect(dbDateTime('2027-07-05T00:00:00Z')).toBe('2027-07-04 19:00:00');
    expect(dbDateTime('2027-07-05T02:00:00+02:00')).toBe('2027-07-04 19:00:00');
    expect(dbDateTime('2027-07-05T00:00:30.900Z')).toBe('2027-07-04 19:00:30');
    expect(dbDateTime(null)).toBeNull();
  });

  it('clock times and lengths become TIME values', () => {
    expect(dbClock('09:05')).toBe('09:05:00');
    expect(dbClock(null)).toBeNull();
    expect(dbLength(90)).toBe('1:30:00');
    expect(dbLength(1500)).toBe('25:00:00');
    expect(dbLength(50_339)).toBe('838:59:00');
    expect(dbLength(null)).toBeNull();
  });

  it('a Standard game has no lengths and a Fast game no clock times', () => {
    expect(deadlineParams({ speed: 'Standard', dusk: '18:00', dawn: null })).toEqual(['Standard', '18:00:00', null, null, null]);
    expect(deadlineParams({ speed: 'Fast', dayMinutes: 720, nightMinutes: 240 })).toEqual(['Fast', null, null, '12:00:00', '4:00:00']);
  });
});

describe('is there a BGG thread', () => {
  it('reads the XML API answer', () => {
    expect(threadFromXml('<thread id="123" numarticles="1"><subject>Werewolf</subject></thread>', 123)).toBe('found');
    expect(threadFromXml('<thread id="124"></thread>', 123)).toBe('missing');
    expect(threadFromXml('<error message="Thread not found"/>', 123)).toBe('missing');
    expect(threadFromXml('<html>maintenance</html>', 123)).toBe('unknown');
  });

  function fakeFetch(make: () => Response) {
    const seen: { url: string; headers: Record<string, string> }[] = [];
    const f = (async (url: URL, init?: RequestInit) => {
      seen.push({ url: String(url), headers: init?.headers as Record<string, string> });
      return make();
    }) as typeof fetch;
    return { f, seen };
  }

  it('asks once, as Cassandra, with the token', async () => {
    const { f, seen } = fakeFetch(() => new Response('<thread id="77"><articles/></thread>'));
    expect(await bggThreadExists(77, 'tok', { fetch: f })).toBe('found');
    expect(seen).toEqual([
      {
        url: 'https://boardgamegeek.com/xmlapi2/thread?id=77&count=1',
        headers: { 'User-Agent': TEST_BGG_USER_AGENT, Authorization: 'Bearer tok' },
      },
    ]);
  });

  it('404 is no such thread; anything else that fails is unknown', async () => {
    expect(await bggThreadExists(77, 'tok', { fetch: fakeFetch(() => new Response('', { status: 404 })).f })).toBe('missing');
    expect(await bggThreadExists(77, 'tok', { fetch: fakeFetch(() => new Response('', { status: 429 })).f })).toBe('unknown');
    expect(await bggThreadExists(77, 'tok', { fetch: fakeFetch(() => new Response('', { status: 500 })).f })).toBe('unknown');
    const thrown = (async () => {
      throw new Error('down');
    }) as unknown as typeof fetch;
    expect(await bggThreadExists(77, 'tok', { fetch: thrown })).toBe('unknown');
  });

  it('without the API token BGG is never asked', async () => {
    const { f, seen } = fakeFetch(() => new Response('<thread id="77"/>'));
    expect(await bggThreadExists(77, null, { fetch: f })).toBe('unknown');
    expect(seen).toEqual([]);
  });
});
