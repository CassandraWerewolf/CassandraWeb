// game_delete: delete a game that hasn't started, with its sub-threads and every
// related row (sql/procedures/game/game_delete.sql). Changes data: test data only.
// The tests run in order and build on each other.
import { describe, expect, it } from 'vitest';
import { ProcConflict, ProcRefusal, callProc } from '../../src/db/callProc.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

useCallProc();

const USER = { admin: 1, mod: 2, outsider: 4, staff: 5 };

/**
 * A count, as root.
 *
 * @param sql - a SELECT that gives one number
 * @returns the number
 */
async function count(sql: string): Promise<number> {
  const [row] = await rootQuery<{ n: number }>(`SELECT (${sql}) AS n`);
  return Number(row?.n);
}

describe.runIf(withFixtures)('game_delete', () => {
  it('refuses someone who is neither a moderator nor an admin', async () => {
    await expect(callProc('player', 'game_delete', [USER.outsider, 10])).rejects.toEqual(new ProcRefusal('game_delete', 'not_allowed'));
  });

  it("refuses a game that doesn't exist", async () => {
    await expect(callProc('player', 'game_delete', [USER.mod, 999])).rejects.toEqual(new ProcRefusal('game_delete', 'game_not_found'));
  });

  it('refuses a game that has started', async () => {
    await expect(callProc('player', 'game_delete', [USER.mod, 20])).rejects.toEqual(new ProcRefusal('game_delete', 'game_started'));
  });

  it("refuses staff who don't moderate the game", async () => {
    await expect(callProc('staff', 'game_delete', [USER.staff, 40])).rejects.toEqual(new ProcRefusal('game_delete', 'not_allowed'));
  });

  it('is stopped by a foreign key when another game points at it, and changes nothing', async () => {
    // A player of game 20 stands in game 30's only location.
    const err = await callProc('player', 'game_delete', [USER.mod, 30]).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ProcConflict);
    expect((err as ProcConflict).errno).toBe(1451);
    expect(await count('SELECT COUNT(*) FROM Games WHERE id = 30')).toBe(1);
    expect(await count('SELECT COUNT(*) FROM Moderators WHERE game_id = 30')).toBe(1);
    expect(await count('SELECT COUNT(*) FROM Locations WHERE game_id = 30')).toBe(1);
  });

  it('lets an admin delete a game they don\'t moderate, its live events too', async () => {
    // Every change writes a live event, so a game that can be deleted usually has some.
    await rootQuery("INSERT INTO Live_events (kind, game_id) VALUES ('game', 40)");
    expect(await callProc('admin', 'game_delete', [USER.admin, 40])).toEqual([{ games_deleted: 1 }]);
    expect(await count('SELECT COUNT(*) FROM Live_events WHERE game_id = 40')).toBe(0);
    expect(await count('SELECT COUNT(*) FROM Games WHERE id = 40')).toBe(0);
    expect(await count('SELECT COUNT(*) FROM Seats WHERE game_id = 40')).toBe(0);
    expect(await count('SELECT COUNT(*) FROM Players WHERE game_id = 40')).toBe(0);
  });

  it('lets the moderator delete a game with its sub-threads and every related row', async () => {
    // An automod log line, and an outbox post the game waits for (rebuild migration 39).
    await rootQuery("INSERT INTO AM_game_log (game_id, step, message) VALUES (10, 'test', 'a line')");
    await rootQuery("INSERT INTO Bgg_actions (kind, game_id) VALUES ('thread_text', 10)");
    await rootQuery("UPDATE Games SET automod_wait_action_id = (SELECT MAX(id) FROM Bgg_actions WHERE game_id = 10 AND kind = 'thread_text') WHERE id = 10");
    expect(await callProc('player', 'game_delete', [USER.mod, 10])).toEqual([{ games_deleted: 3 }]);
    const left: Record<string, number> = {};
    const checks: Record<string, string> = {
      games: 'SELECT COUNT(*) FROM Games WHERE id IN (10, 11, 12)',
      players: 'SELECT COUNT(*) FROM Players WHERE game_id IN (10, 11, 12)',
      moderators: 'SELECT COUNT(*) FROM Moderators WHERE game_id IN (10, 11, 12)',
      seats: 'SELECT COUNT(*) FROM Seats WHERE game_id IN (10, 11, 12)',
      chat_rooms: 'SELECT COUNT(*) FROM Chat_rooms WHERE game_id IN (10, 11, 12)',
      chat_members: 'SELECT COUNT(*) FROM Chat_users WHERE room_id IN (100, 101)',
      chat_messages: 'SELECT COUNT(*) FROM Chat_messages WHERE room_id IN (100, 101)',
      chat_thread_reads: 'SELECT COUNT(*) FROM Chat_thread_reads WHERE room_id IN (100, 101)',
      chat_reads: 'SELECT COUNT(*) FROM Chat_reads WHERE room_id IN (100, 101)',
      chat_edits: 'SELECT COUNT(*) FROM Chat_message_edits WHERE message_id BETWEEN 1101 AND 1104',
      chat_reactions: 'SELECT COUNT(*) FROM Chat_reactions WHERE message_id BETWEEN 1101 AND 1104',
      chat_mentions: 'SELECT COUNT(*) FROM Chat_mentions WHERE message_id BETWEEN 1101 AND 1104',
      locations: 'SELECT COUNT(*) FROM Locations WHERE game_id = 10',
      exits: 'SELECT COUNT(*) FROM Exits WHERE game_id = 10',
      loc_exits: 'SELECT COUNT(*) FROM Loc_exits WHERE exit_id = 250',
      items: 'SELECT COUNT(*) FROM Items WHERE game_id = 10',
      item_templates: 'SELECT COUNT(*) FROM Item_templates WHERE game_id = 10',
      orders: 'SELECT (SELECT COUNT(*) FROM Item_orders WHERE game_id = 10) + (SELECT COUNT(*) FROM Move_orders WHERE game_id = 10) + (SELECT COUNT(*) FROM Game_orders WHERE game_id = 10)',
      settings: 'SELECT (SELECT COUNT(*) FROM Auto_dusk WHERE game_id = 10) + (SELECT COUNT(*) FROM Physics_processing WHERE game_id = 10) + (SELECT COUNT(*) FROM CC_info WHERE game_id = 10) + (SELECT COUNT(*) FROM Wolfy_games WHERE game_id = 10)',
      posts: 'SELECT COUNT(*) FROM Posts WHERE game_id = 11',
      votes: 'SELECT (SELECT COUNT(*) FROM Votes WHERE game_id = 11) + (SELECT COUNT(*) FROM Tally WHERE game_id = 11)',
      day_log: 'SELECT COUNT(*) FROM Game_day_log WHERE game_id = 11',
      automod_log: 'SELECT COUNT(*) FROM AM_game_log WHERE game_id = 10',
      outbox: 'SELECT COUNT(*) FROM Bgg_actions WHERE game_id = 10',
    };
    for (const [name, sql] of Object.entries(checks)) left[name] = await count(sql);
    expect(left).toEqual(Object.fromEntries(Object.keys(checks).map((k) => [k, 0])));
  });

  it('clears references to the deleted games from rows that stay', async () => {
    // Game 20's gate led to sub-thread 11.
    expect(await count('SELECT COUNT(*) FROM Locations WHERE id = 210 AND subgame_id IS NULL')).toBe(1);
    expect(await count('SELECT COUNT(*) FROM Users WHERE id BETWEEN 1 AND 6')).toBe(6);
    expect(await count('SELECT COUNT(*) FROM Games WHERE id IN (20, 30)')).toBe(2);
  });
});
