// game_cancel_stale: the stale-game job cancels a game still stale 14 days
// after its warning (sql/procedures/game/game_cancel_stale.sql). Changes data:
// test data only.
import { describe, expect, it } from 'vitest';
import { callProc } from '../../src/db/callProc.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

useCallProc();

async function status(id: number): Promise<string | undefined> {
  const [row] = await rootQuery<{ status: string }>('SELECT status FROM Games WHERE id = ?', [id]);
  return row?.status;
}

describe.runIf(withFixtures)('game_cancel_stale', () => {
  it.each([
    [216, 'stale, but warned only 10 days ago'],
    [217, 'stale, never warned'],
    [218, 'warned 20 days ago, but not stale now'],
    [212, 'in progress'],
    [999, "doesn't exist"],
  ])('leaves game %i alone (%s)', async (id) => {
    const before = await status(id);
    const [row] = (await callProc('jobs', 'game_cancel_stale', [id])) as { canceled: number; reason: string | null }[];
    expect(row).toMatchObject({ canceled: 0, reason: null });
    expect(await status(id)).toBe(before);
  });

  it.each([
    [215, 'date', 7215, 'start date 20 days ago, warned 15 days ago'],
    [219, 'full', 7219, 'full for 40 days, warned 15 days ago'],
  ])('cancels game %i: %s (%s)', async (id, reason, post) => {
    expect(await callProc('jobs', 'game_cancel_stale', [id])).toEqual([{ canceled: 1, reason, player_list_id: post }]);
    expect(await status(id)).toBe('Canceled');
  });

  it('answers 0 the second time', async () => {
    expect(await callProc('jobs', 'game_cancel_stale', [215])).toEqual([{ canceled: 0, reason: null, player_list_id: 7215 }]);
  });
});
