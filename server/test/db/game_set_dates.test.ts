// game_set_dates and the stale-game warning: a new start date clears
// stale_notice_at (Todd, 2026-12-23: warnings stick until the game leaves
// Sign-up or its date changes); the same start date keeps it. Game 2033,
// moderated by 2040, warned 2 days ago (fixtures.sql). A starts-when-full game
// ignores the start date sent: it keeps the day it became one (Todd, 2026-12-30).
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

  it('starts when full: becoming one sets today; after that a start date sent is ignored', async () => {
    const start = async () =>
      (await rootQuery<{ s: string; swf: string }>("SELECT DATE_FORMAT(start_date, '%Y-%m-%d %H:%i') AS s, swf FROM Games WHERE id = ?", [GAME]))[0];
    const [{ today }] = (await rootQuery<{ today: string }>("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d 00:00') AS today")) as [{ today: string }];
    await callProc('player', 'game_set_dates', [2040, GAME, '2029-12-14 00:00:00', null, 1]);
    expect(await start()).toEqual({ s: today, swf: 'Yes' });
    await callProc('player', 'game_set_dates', [2040, GAME, '2030-01-01 00:00:00', null, 1]);
    expect(await start()).toEqual({ s: today, swf: 'Yes' });
    // Back to a dated game: the date sent counts again.
    await callProc('player', 'game_set_dates', [2040, GAME, '2027-02-01 18:00:00', null, 0]);
    expect(await start()).toEqual({ s: '2027-02-01 18:00', swf: 'No' });
  });
});
