// game_cancel: a moderator or an admin cancels a game in Sign-up
// (sql/procedures/game/game_cancel.sql). Changes data: test data only.
import { describe, expect, it } from 'vitest';
import { ProcRefusal, callProc } from '../../src/db/callProc.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

useCallProc();

const U = { admin: 950, staff: 951, outsider: 952, mod: 953, blockedMod: 959 };

async function status(id: number): Promise<string | undefined> {
  const [row] = await rootQuery<{ status: string }>('SELECT status FROM Games WHERE id = ?', [id]);
  return row?.status;
}

const refusal = (code: string) => new ProcRefusal('game_cancel', code);

describe.runIf(withFixtures)('game_cancel', () => {
  it("refuses a game that doesn't exist", async () => {
    await expect(callProc('player', 'game_cancel', [U.mod, 999])).rejects.toEqual(refusal('game_not_found'));
  });

  it("refuses someone who doesn't moderate the game, staff and a blocked moderator too", async () => {
    await expect(callProc('player', 'game_cancel', [U.outsider, 211])).rejects.toEqual(refusal('not_allowed'));
    await expect(callProc('staff', 'game_cancel', [U.staff, 211])).rejects.toEqual(refusal('not_allowed'));
    await expect(callProc('player', 'game_cancel', [U.blockedMod, 211])).rejects.toEqual(refusal('not_allowed'));
    expect(await status(211)).toBe('Sign-up');
  });

  it('refuses a game that has started', async () => {
    await expect(callProc('player', 'game_cancel', [U.mod, 212])).rejects.toEqual(refusal('not_in_signup'));
    expect(await status(212)).toBe('In Progress');
  });

  it("lets the moderator cancel, and returns Cassandra's sign-up post", async () => {
    expect(await callProc('player', 'game_cancel', [U.mod, 210])).toEqual([{ canceled: 1, player_list_id: 7210 }]);
    expect(await status(210)).toBe('Canceled');
  });

  it("lets an admin cancel a game they don't moderate", async () => {
    expect(await callProc('admin', 'game_cancel', [U.admin, 211])).toEqual([{ canceled: 1, player_list_id: null }]);
    expect(await status(211)).toBe('Canceled');
  });

  it('answers 0 for a game canceled already, and changes nothing', async () => {
    expect(await callProc('player', 'game_cancel', [U.mod, 213])).toEqual([{ canceled: 0, player_list_id: 7213 }]);
  });

  it('cancels once when two requests race', async () => {
    const results = await Promise.all([
      callProc('player', 'game_cancel', [U.mod, 214]),
      callProc('player', 'game_cancel', [U.mod, 214]),
    ]);
    expect(results.map((r) => (r as { canceled: number }[])[0]?.canceled).sort()).toEqual([0, 1]);
    expect(await status(214)).toBe('Canceled');
  });
});
