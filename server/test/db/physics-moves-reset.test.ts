// A moderator's phase change resets physics moves (game_set_status), as
// the vote scanner does for Cassandra's [Dawn] and [Dusk]: at a new day
// phase when the game resets at dawn, at a new night phase when it resets
// at dusk (Todd, 2026-12-25). Test data: game 2024 (fixtures.sql), moderated
// by 2032.
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { callProc } from '../../src/db/callProc.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

useCallProc();

const MOD = 2032;
const G = 2024;

const setStatus = (phase: 'day' | 'night', day: number) => callProc('player', 'game_set_status', [MOD, G, 'In Progress', phase, day]);
const moves = async () =>
  (await rootQuery<{ phys_moves: number }>('SELECT phys_moves FROM Seats WHERE game_id = ? ORDER BY id', [G])).map((r) => r.phys_moves);

async function reset(resetMoves: 'none' | 'dawn' | 'dusk') {
  await rootQuery("UPDATE Games SET status = 'In Progress', phase = 'day', day = 1, phys_reset_moves = ? WHERE id = ?", [resetMoves, G]);
  await rootQuery('UPDATE Seats SET phys_moves = 3 WHERE game_id = ?', [G]);
}

describe.runIf(withFixtures)('a manual phase change resets physics moves', () => {
  beforeEach(() => reset('dawn'));
  afterAll(async () => {
    await reset('dawn');
    await rootQuery('UPDATE Seats SET phys_moves = 0 WHERE game_id = ?', [G]);
    await rootQuery('DELETE FROM Game_day_log WHERE game_id = ?', [G]);
  });

  it('dawn: at a new day phase only', async () => {
    await setStatus('night', 1);
    expect(await moves()).toEqual([3, 3, 3, 3]);
    await setStatus('day', 2);
    expect(await moves()).toEqual([0, 0, 0, 0]);
    await rootQuery('UPDATE Seats SET phys_moves = 2 WHERE game_id = ?', [G]);
    await setStatus('day', 2); // no change of phase or day
    expect(await moves()).toEqual([2, 2, 2, 2]);
  });

  it('dusk: at a new night phase only; none: never', async () => {
    await reset('dusk');
    await setStatus('day', 2);
    expect(await moves()).toEqual([3, 3, 3, 3]);
    await setStatus('night', 2);
    expect(await moves()).toEqual([0, 0, 0, 0]);
    await reset('none');
    await setStatus('night', 1);
    await setStatus('day', 2);
    expect(await moves()).toEqual([3, 3, 3, 3]);
  });
});
