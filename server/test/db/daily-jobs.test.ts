// The daily jobs against the database (phase 6): job_daily_claim and
// job_daily_done (rebuild migration 41), the stale-game job's procedures
// (stale_games_list, stale_games_tidy, stale_games_warn, with the existing
// game_cancel_stale), bgg_mail_user_add, and live_events_trim. Test data:
// users 2040-2042, games 2027-2032 (fixtures.sql). The other fixtures' games
// are left out of the checks: the job's lists cover the whole database.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { callProc } from '../../src/db/callProc.ts';
import { dailyRound } from '../../src/jobs/daily.ts';
import { staleGamesList } from '../../src/jobs/staleGames.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

useCallProc();

const MINE = [2027, 2028, 2029, 2030, 2031, 2032];
const mine = <T extends { id: number }>(rows: T[]) => rows.filter((r) => MINE.includes(Number(r.id)));
const game = async (id: number) =>
  (await rootQuery<{ status: string; full_since: string | null; stale_notice_at: string | null }>(
    'SELECT status, full_since, stale_notice_at FROM Games WHERE id = ?',
    [id],
  ))[0]!;

describe.runIf(withFixtures)('the daily jobs (database)', () => {
  // The fixtures' state again: the access test calls stale_games_tidy (with
  // the rest of the jobs procedures), and the test files' order varies.
  beforeAll(async () => {
    await rootQuery(
      `UPDATE Games SET full_since = NULL, status = IF(id = 2030, 'In Progress', 'Sign-up'),
              stale_notice_at = CASE id WHEN 2028 THEN NOW() - INTERVAL 20 DAY WHEN 2030 THEN NOW() - INTERVAL 5 DAY
                                        WHEN 2031 THEN NOW() - INTERVAL 20 DAY WHEN 2032 THEN NOW() - INTERVAL 3 DAY END
        WHERE id BETWEEN 2027 AND 2032`,
    );
  });

  afterAll(async () => {
    await rootQuery("DELETE FROM Job_runs WHERE name LIKE 'test_%'");
    await rootQuery('DELETE FROM Bgg_actions WHERE game_id BETWEEN 2027 AND 2032 OR user_id BETWEEN 2040 AND 2042');
  });

  it('job_daily_claim: once a day, never for an earlier day; job_daily_done records the result', async () => {
    const claim = async (day: string) => Number((await callProc<{ claimed: number }>('jobs', 'job_daily_claim', ['test_job', day]))[0]!.claimed);
    expect(await claim('2026-12-24')).toBe(1);
    expect(await claim('2026-12-24')).toBe(0);
    expect(await claim('2026-12-23')).toBe(0);
    await callProc('jobs', 'job_daily_done', ['test_job', 'x'.repeat(600)]);
    const [row] = await rootQuery<{ last_day: string; result: string; finished_at: string | null }>(
      "SELECT last_day, result, finished_at FROM Job_runs WHERE name = 'test_job'",
    );
    expect(row).toMatchObject({ last_day: '2026-12-24' });
    expect(row!.result).toHaveLength(500);
    expect(row!.finished_at).not.toBeNull();
    expect(await claim('2026-12-25')).toBe(1);
  });

  it('dailyRound on the real claim: a second copy or check the same day runs nothing', async () => {
    let runs = 0;
    const tasks = [{ name: 'test_round', run: async () => `${++runs} run` }];
    const now = () => Temporal.Instant.from('2026-12-25T12:00:00Z');
    const log: string[] = [];
    expect(await dailyRound(tasks, { log: (l) => log.push(l), now })).toEqual(['test_round']);
    expect(await dailyRound(tasks, { log: (l) => log.push(l), now })).toEqual([]);
    expect(runs).toBe(1);
    const [row] = await rootQuery<{ result: string }>("SELECT result FROM Job_runs WHERE name = 'test_round'");
    expect(row!.result).toBe('1 run');
  });

  it('stale_games_list leaves out a moderator deleted on BGG; the game is still handled', async () => {
    await rootQuery('UPDATE Users SET bgg_deleted_at = NOW() WHERE id = 2041');
    try {
      const warn = mine(await staleGamesList()).find((g) => g.id === 2027)!;
      expect(warn.step).toBe('warn');
      expect(warn.moderators).toEqual([{ id: 2040, name: 'Ds Mod' }]);
    } finally {
      await rootQuery('UPDATE Users SET bgg_deleted_at = NULL WHERE id = 2041');
    }
  });

  it('the stale-game job: list, tidy (fill, forget; warnings stick), cancel, warn', async () => {
    const before = mine(await staleGamesList());
    const steps = Object.fromEntries(before.map((g) => [g.id, g.step]));
    expect(steps).toEqual({ 2027: 'warn', 2028: 'cancel', 2029: 'fill', 2030: 'forget', 2031: 'forget' });
    const warn = before.find((g) => g.id === 2027)!;
    // Cassandra (306) is never written to; by name.
    expect(warn.moderators).toEqual([
      { id: 2040, name: 'Ds Mod' },
      { id: 2041, name: 'ds mod b' },
    ]);
    expect(warn).toMatchObject({ reason: 'date', thread_id: 92027 });

    const [tidy] = await callProc<{ filled: number; forgotten: number }>('jobs', 'stale_games_tidy');
    expect(Number(tidy!.filled)).toBeGreaterThanOrEqual(1);
    expect(Number(tidy!.forgotten)).toBeGreaterThanOrEqual(2);
    expect((await game(2029)).full_since).not.toBeNull();
    expect((await game(2030)).stale_notice_at).toBeNull();
    expect((await game(2031)).stale_notice_at).toBeNull();
    expect((await game(2032)).stale_notice_at).not.toBeNull(); // sticks
    expect((await game(2028)).stale_notice_at).not.toBeNull();
    // The filled game isn't stale yet: its 30 days start now.
    expect(Object.fromEntries(mine(await staleGamesList()).map((g) => [g.id, g.step]))).toEqual({ 2027: 'warn', 2028: 'cancel' });

    expect(await callProc('jobs', 'game_cancel_stale', [2028])).toEqual([{ canceled: 1, reason: 'date', player_list_id: 920281 }]);
    expect((await game(2028)).status).toBe('Canceled');

    // Only stale games with no warning are warned; the rest are left alone.
    const warned = await callProc<{ id: number }>('jobs', 'stale_games_warn', [JSON.stringify([2027, 2032, 2031, 999999])]);
    expect(warned.map((r) => Number(r.id))).toEqual([2027]);
    expect((await game(2027)).stale_notice_at).not.toBeNull();
    expect(await callProc('jobs', 'stale_games_warn', [JSON.stringify([2027])])).toEqual([]);
    expect(await callProc('jobs', 'stale_games_warn', ['not json'])).toEqual([]);
    // The canceled game's warning goes at the next tidy.
    expect(mine(await staleGamesList()).map((g) => [g.id, g.step])).toEqual([[2028, 'forget']]);
  });

  it('bgg_mail_user_add: a GeekMail with its text, for the outbox', async () => {
    const [row] = await callProc<{ id: number }>('jobs', 'bgg_mail_user_add', [2040, 'Your game', 'Body']);
    const id = Number(row!.id);
    const [claimed] = await callProc<Record<string, unknown>>('jobs', 'bgg_action_claim', [id]);
    expect(claimed).toMatchObject({ kind: 'mail_user_text', game_id: null, user_id: 2040, user_name: 'Ds Mod', subject: 'Your game', body: 'Body' });
  });

  it('live_events_trim: rows older than a day go, the newest stays', async () => {
    await rootQuery("INSERT INTO Live_events (kind, game_id, created_at) VALUES ('game', 2027, NOW(3) - INTERVAL 2 DAY)");
    const [{ id: old }] = (await rootQuery<{ id: number }>('SELECT MAX(id) AS id FROM Live_events')) as [{ id: number }];
    await rootQuery("INSERT INTO Live_events (kind, game_id) VALUES ('game', 2027)");
    const [r] = await callProc<{ deleted: number }>('jobs', 'live_events_trim');
    expect(Number(r!.deleted)).toBeGreaterThanOrEqual(1);
    expect(await rootQuery('SELECT id FROM Live_events WHERE id = ?', [old])).toEqual([]);
    expect((await rootQuery('SELECT id FROM Live_events WHERE id > ?', [old])).length).toBeGreaterThanOrEqual(1);
  });
});
