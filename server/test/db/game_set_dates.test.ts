// game_set_dates and the stale-game warning: a new start date clears
// stale_notice_at (Todd, 2026-12-23: warnings stick until the game leaves
// Sign-up or its date changes); the same start date keeps it. Game 2033,
// moderated by 2040, warned 2 days ago (fixtures.sql).
import { describe, expect, it } from 'vitest';
import { callProc } from '../../src/db/callProc.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

useCallProc();

const GAME = 2033;
const notice = async () =>
  (await rootQuery<{ n: unknown }>('SELECT stale_notice_at AS n FROM Games WHERE id = ?', [GAME]))[0]!.n;

describe.runIf(withFixtures)('game_set_dates and the stale warning', () => {
  it('the same start date (a new end date) keeps the warning', async () => {
    await callProc('player', 'game_set_dates', [2040, GAME, '2026-11-01 18:00:00', '2026-11-20 18:00:00', 0]);
    expect(await notice()).not.toBeNull();
  });

  it('a new start date clears it', async () => {
    await callProc('player', 'game_set_dates', [2040, GAME, '2027-01-10 18:00:00', null, 0]);
    expect(await notice()).toBeNull();
    const [row] = await rootQuery<{ s: string; e: unknown }>(
      "SELECT DATE_FORMAT(start_date, '%Y-%m-%d %H:%i') AS s, end_date AS e FROM Games WHERE id = ?",
      [GAME],
    );
    expect(row).toEqual({ s: '2027-01-10 18:00', e: null });
  });
});
