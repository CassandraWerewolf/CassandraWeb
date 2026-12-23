// game_is_full: whether a game has as many players as its limit
// (sql/procedures/games/game_is_full.sql). A helper (Access: none), so it's
// called as root here.
import { describe, expect, it } from 'vitest';
import { rootQuery, withFixtures } from './helpers.ts';

describe.runIf(withFixtures)('game_is_full', () => {
  const cases: [number, number, string][] = [
    [122, 1, '2 players of 2'],
    [121, 0, '2 players of 4'],
    [127, 0, 'no players of 8'],
    [125, 0, 'no player limit'],
    [999, 0, "a game that doesn't exist"],
  ];
  it.each(cases)('game %i → %i (%s)', async (id, full) => {
    const [row] = await rootQuery<{ full: number }>('SELECT game_is_full(?) AS full', [id]);
    expect(Number(row?.full)).toBe(full);
  });
});
