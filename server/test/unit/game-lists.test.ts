// Step 5.2 without a database: the sign-up list's first dusk and dawn (ported
// from werewolf/api/signups.php, across the clock changes), the front page's
// clock times and lengths, and the search limit.
import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { minuteLimiter, SEARCHES_PER_MINUTE } from '../../src/api/routes/games.ts';
import { clockTime, firstDuskDawn, lengthMinutes } from '../../src/games/lists.ts';
import { fakeAuth } from '../support/fake-auth.ts';

const NOW = Temporal.Instant.from('2026-12-24T12:00:00Z'); // 06:00 in Chicago

describe('a sign-up game\'s first dusk and dawn', () => {
  it.each([
    // start (UTC), starts when full, dusk, dawn → dusk, dawn
    ['a winter start', '2026-12-28T06:00:00Z', false, '18:00:00', '10:00:00', '2026-12-29T00:00:00Z', '2026-12-29T16:00:00Z'],
    ['dawn later the same day', '2026-12-28T06:00:00Z', false, '08:00:00', '20:00:00', '2026-12-28T14:00:00Z', '2026-12-29T02:00:00Z'],
    ['the day the clocks go forward', '2027-03-14T06:00:00Z', false, '18:00:00', '10:00:00', '2027-03-14T23:00:00Z', '2027-03-15T15:00:00Z'],
    ['the night the clocks go forward', '2027-03-13T18:00:00Z', false, '18:00:00', '10:00:00', '2027-03-14T00:00:00Z', '2027-03-14T15:00:00Z'],
    ['the night the clocks go back', '2026-10-31T17:00:00Z', false, '18:00:00', '10:00:00', '2026-10-31T23:00:00Z', '2026-11-01T16:00:00Z'],
    ['starts when full: today', '2027-01-30T06:00:00Z', true, '18:00:00', '10:00:00', '2026-12-25T00:00:00Z', '2026-12-25T16:00:00Z'],
    ['no start date: today', null, false, '18:00:00', '10:00:00', '2026-12-25T00:00:00Z', '2026-12-25T16:00:00Z'],
    ['a dusk past midnight rolls on', '2026-12-28T06:00:00Z', false, '36:00:00', '10:00:00', '2026-12-29T18:00:00Z', '2026-12-30T16:00:00Z'],
    ['no dawn time', '2026-12-28T06:00:00Z', false, '18:00:00', null, '2026-12-29T00:00:00Z', null],
    ['no dusk time', '2026-12-28T06:00:00Z', false, null, '10:00:00', null, null],
  ])('%s', (_name, start, whenFull, dusk, dawn, wantDusk, wantDawn) => {
    expect(firstDuskDawn(start, whenFull, dusk, dawn, NOW)).toEqual({ dusk: wantDusk, dawn: wantDawn });
  });
});

describe('the front page\'s times', () => {
  it.each([
    ['18:00:00', '18:00'],
    ['8:30:00', '08:30'],
    ['36:00:00', '36:00'],
    [null, null],
    ['', null],
  ])('clockTime(%j)', (value, want) => expect(clockTime(value)).toBe(want));

  it.each([
    ['00:30:00', 30],
    ['24:00:00', 1440],
    ['00:00:00', null],
    [null, null],
  ])('lengthMinutes(%j)', (value, want) => expect(lengthMinutes(value)).toBe(want));
});

describe('the search limit', () => {
  it('allows 60 a minute per address, then says how long to wait', () => {
    let now = 1_000_000;
    const limit = minuteLimiter(3, () => now);
    expect([limit('a'), limit('a'), limit('a')]).toEqual([0, 0, 0]);
    now += 15_000;
    expect(limit('a')).toBe(45);
    expect(limit('b')).toBe(0);
    now += 45_000;
    expect(limit('a')).toBe(0);
  });

  it('answers 429 with Retry-After once an address has searched 60 times', async () => {
    const app = buildApp({ logLevel: 'silent', trustProxy: false }, { auth: fakeAuth(), live: null });
    // An empty search is refused (400) without the database, but still counts.
    for (let i = 0; i < SEARCHES_PER_MINUTE; i++) {
      const path = i % 2 ? '/api/search/games?q=' : '/api/search/players?q=';
      expect((await app.inject({ method: 'GET', url: path })).statusCode).toBe(400);
    }
    const res = await app.inject({ method: 'GET', url: '/api/search/players?q=Beo' });
    expect(res.statusCode).toBe(429);
    expect(res.json().error).toBe('too_many');
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0);
    await app.close();
  });

  it('refuses a player search of only spaces', async () => {
    const app = buildApp({ logLevel: 'silent', trustProxy: false }, { auth: fakeAuth(), live: null });
    const res = await app.inject({ method: 'GET', url: '/api/search/players?q=%20%20' });
    expect(res.statusCode).toBe(400);
    await app.close();
  });

  it('refuses a search longer than 100 characters', async () => {
    const app = buildApp({ logLevel: 'silent', trustProxy: false }, { auth: fakeAuth(), live: null });
    const res = await app.inject({ method: 'GET', url: `/api/search/games?q=${'x'.repeat(101)}` });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('bad_request');
    await app.close();
  });
});

describe('the game lists', () => {
  it('refuses an unknown list before reading anything', async () => {
    const app = buildApp({ logLevel: 'silent', trustProxy: false }, { auth: fakeAuth(), live: null });
    const res = await app.inject({ method: 'GET', url: '/api/games?type=secret', headers: { cookie: 'who=player' } });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toBe('bad_request');
    await app.close();
  });
});
