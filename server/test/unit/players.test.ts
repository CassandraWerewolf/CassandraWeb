// Players' pages (step 5.4a): the parts worked out in Node. The rules about
// who sees what are in SQL and tested in test/db/api-players.test.ts.
import { describe, expect, it } from 'vitest';
import { ProfileInput } from 'cassy-shared/api';
import { cleanedText, resultCounts } from '../../src/players/pages.ts';

describe('resultCounts', () => {
  it('adds each team into the totals; decided is Won + Lost', () => {
    const r = resultCounts([
      { side: 'Good', result: 'Won', games: 3 },
      { side: 'Good', result: 'Lost', games: 2 },
      { side: 'Evil', result: 'Lost', games: 4 },
      { side: 'Other', result: 'Other', games: 1 },
      { side: null, result: 'Unknown', games: 5 },
    ]);
    expect(r.all).toEqual({ Won: 3, Lost: 6, Other: 1, Unknown: 5, decided: 9 });
    expect(r.Good).toEqual({ Won: 3, Lost: 2, Other: 0, Unknown: 0, decided: 5 });
    expect(r.Evil).toEqual({ Won: 0, Lost: 4, Other: 0, Unknown: 0, decided: 4 });
    expect(r.Other).toEqual({ Won: 0, Lost: 0, Other: 1, Unknown: 0, decided: 0 });
  });

  it('no games: all zero', () => {
    expect(resultCounts([]).all).toEqual({ Won: 0, Lost: 0, Other: 0, Unknown: 0, decided: 0 });
  });
});

describe('cleanedText', () => {
  it('keeps links, drops scripts, and treats empty as none', () => {
    expect(cleanedText('see <a href="https://example.com/">this</a><script>x()</script>')).toContain('href="https://example.com/"');
    expect(cleanedText('<script>x()</script>')).toBeNull();
    expect(cleanedText('   ')).toBeNull();
    expect(cleanedText(null)).toBeNull();
    expect(cleanedText('<a href="javascript:alert(1)">x</a>')).not.toContain('javascript');
  });
});

describe('ProfileInput', () => {
  const ok = {
    realName: null, email: null, twitter: null, nameOrigin: null, birthday: null, gender: null, location: null, timeZone: null,
    mbti: null, freeHours: null, job: null, family: null, religion: null, maxMessages: 50, comments: null, chatColor: '#000000',
  };
  it('accepts an empty profile and refuses bad values', () => {
    expect(ProfileInput.safeParse(ok).success).toBe(true);
    expect(ProfileInput.safeParse({ ...ok, chatColor: 'red' }).success).toBe(false);
    expect(ProfileInput.safeParse({ ...ok, gender: 'X' }).success).toBe(false);
    expect(ProfileInput.safeParse({ ...ok, birthday: '1990-1-1' }).success).toBe(false);
    expect(ProfileInput.safeParse({ ...ok, comments: 'x'.repeat(2001) }).success).toBe(false);
    expect(ProfileInput.safeParse({ ...ok, realName: 'x'.repeat(51) }).success).toBe(false);
    expect(ProfileInput.safeParse({ ...ok, maxMessages: -1 }).success).toBe(false);
  });
});
