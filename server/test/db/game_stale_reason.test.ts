// game_stale_reason: why a game in Sign-up is stale (sql/procedures/games/game_stale_reason.sql).
// A helper (Access: none), so it's called as root here.
import { describe, expect, it } from 'vitest';
import { rootQuery, withFixtures } from './helpers.ts';

describe.runIf(withFixtures)('game_stale_reason', () => {
  const cases: [number, string | null, string][] = [
    [101, null, 'start date in 2 days'],
    [102, 'date', 'start date 5 days ago (fast)'],
    [113, 'date', 'start date 4 days ago (standard)'],
    [108, null, 'no start date'],
    [104, null, 'automod, even far off'],
    [129, null, 'automod, even 400 days old'],
    [122, null, 'full for 5 days'],
    [123, 'full', 'full for 40 days'],
    [121, null, 'not full, 10 days old'],
    [124, 'open', 'not full, 400 days old'],
    [106, 'open', 'not full, 400 days old (fast)'],
    [125, null, 'no player limit'],
    [131, null, 'in progress, not in sign-up'],
    [200, null, 'start date exactly 3 days ago: not yet'],
    [201, null, 'full for exactly 30 days: not yet'],
    [202, null, 'not full, exactly 365 days old: not yet'],
    [999, null, "a game that doesn't exist"],
  ];
  it.each(cases)('game %i → %s (%s)', async (id, reason) => {
    const [row] = await rootQuery<{ reason: string | null }>('SELECT game_stale_reason(?) AS reason', [id]);
    expect(row?.reason).toBe(reason);
  });
});
