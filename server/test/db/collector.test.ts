// The post collector against the database (phase 6, step 5): the procedures
// collector_due_games, collector_save_posts, collector_rescan, and a round of
// src/jobs/collector.ts with BGG stood in for by invented XML. Test data:
// users 2016-2018, games 2006-2017 (fixtures.sql, the jobs section).
import { beforeAll, describe, expect, it } from 'vitest';
import { callProc, ProcRefusal } from '../../src/db/callProc.ts';
import { collectRound, type CollectDeps } from '../../src/jobs/collector.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

const JOBS_GAMES = (id: number) => id >= 2006 && id <= 2017;
const due = async () =>
  (await callProc<{ game_id: number; thread_id: number; last_article: number | null; auto_vt: string; final: number }>('jobs', 'collector_due_games', [null]))
    .filter((g) => JOBS_GAMES(g.game_id))
    .map((g) => ({ id: g.game_id, thread: g.thread_id, last: g.last_article, final: Number(g.final) }));
const collectedAt = async (game: number) =>
  (await rootQuery<{ at: string | null; ago: number | null }>('SELECT posts_collected_at AS at, TIMESTAMPDIFF(SECOND, posts_collected_at, NOW()) AS ago FROM Games WHERE id = ?', [game]))[0]!;
const refusal = async (p: Promise<unknown>) => ((await p.catch((e: unknown) => e)) as ProcRefusal).code;
const post = (article_id: number, user_name: string | null, extra: Record<string, unknown> = {}) => ({
  article_id, user_name, time_stamp: '2026-01-05 10:00:00', text: `<b>[vote x]</b> ${article_id}`, num_edits: 0, ...extra,
});

describe.runIf(withFixtures)('the post collector', () => {
  useCallProc();

  // The due rule reads the clock: set the times again now (as fixtures.sql
  // describes them), in case the fixtures loaded a while ago.
  beforeAll(async () => {
    const at = (secs: number) => `SEC_TO_TIME(MOD(TIME_TO_SEC(CURTIME()) + ${secs} + 86400, 86400))`;
    await rootQuery(`UPDATE Games SET
        lynch_time = CASE id WHEN 2006 THEN ${at(21600)} WHEN 2007 THEN ${at(21600)} WHEN 2008 THEN ${at(21600)}
                             WHEN 2010 THEN ${at(1200)} WHEN 2011 THEN ${at(2400)} WHEN 2012 THEN ${at(-180)} ELSE lynch_time END,
        posts_collected_at = CASE id WHEN 2007 THEN NOW() - INTERVAL 3 MINUTE WHEN 2008 THEN NOW() - INTERVAL 6 MINUTE
                             WHEN 2009 THEN NOW() - INTERVAL 30 SECOND WHEN 2010 THEN NOW() - INTERVAL 1 MINUTE
                             WHEN 2011 THEN NOW() - INTERVAL 1 MINUTE WHEN 2012 THEN NOW() - INTERVAL 1 MINUTE
                             WHEN 2015 THEN NOW() - INTERVAL 10 MINUTE ELSE posts_collected_at END
      WHERE id BETWEEN 2006 AND 2017`);
  });

  it('collector_due_games lists the running games that are due, and the last collection of a stopped one', async () => {
    expect(await due()).toEqual([
      { id: 2006, thread: 92006, last: 200601, final: 0 }, // never collected
      { id: 2008, thread: 92008, last: null, final: 0 }, // 6 minutes ago
      { id: 2009, thread: 92009, last: null, final: 0 }, // Fast
      { id: 2010, thread: 92010, last: null, final: 0 }, // day kill in 20 minutes
      { id: 2012, thread: 92012, last: null, final: 0 }, // day kill 3 minutes ago
      { id: 2013, thread: 92013, last: null, final: 0 }, // sub-thread of a running game
      { id: 2015, thread: 92015, last: null, final: 1 }, // stopped running: once more
    ]);
  });

  it("the day-kill window wraps past midnight (the old query's didn't)", async () => {
    const w = (lynch: string, now: string) =>
      rootQuery<{ w: number }>('SELECT MOD(TIME_TO_SEC(?) - TIME_TO_SEC(?) + 86400 + 300, 86400) - 300 AS w', [lynch, now]);
    expect(await w('00:10:00', '23:50:00')).toEqual([{ w: 1200 }]);
    expect(await w('23:58:00', '00:01:00')).toEqual([{ w: -180 }]);
    expect(await w('18:00:00', '17:20:00')).toEqual([{ w: 2400 }]);
  });

  it('collector_due_games with a game id gives that game, due or not', async () => {
    const one = async (id: number) => (await callProc<{ game_id: number; final: number }>('jobs', 'collector_due_games', [id])).map((g) => [g.game_id, Number(g.final)]);
    expect(await one(2007)).toEqual([[2007, 0]]);
    expect(await one(2016)).toEqual([[2016, 1]]);
    expect(await one(2017)).toEqual([]);
    expect(await one(999999)).toEqual([]);
  });

  it('collector_save_posts saves new posts by known names, skips the rest, and sets the collection time', async () => {
    const before = Number((await rootQuery<{ n: number }>("SELECT COUNT(*) AS n FROM Live_events WHERE game_id = 2007 AND kind = 'game'"))[0]!.n);
    const posts = [post(200601, 'Jc Ann'), post(200702, 'jc ann', { num_edits: 2, text: 'café 😀\n  <b>x</b>' }), post(200703, 'Jc Nobody'), post(200704, null)];
    expect(await callProc('jobs', 'collector_save_posts', [2007, 0, JSON.stringify(posts)])).toEqual([
      { inserted: 1, already_stored: 1, unknown: [200703, 200704] },
    ]);
    expect(await rootQuery('SELECT article_id, game_id, user_id, text, num_edits FROM Posts WHERE article_id = 200702')).toEqual([
      { article_id: 200702, game_id: 2007, user_id: 2017, text: 'café 😀\n  <b>x</b>', num_edits: 2 },
    ]);
    expect(await rootQuery("SELECT DATE_FORMAT(time_stamp, '%Y-%m-%d %H:%i:%s') AS t FROM Posts WHERE article_id = 200702")).toEqual([{ t: '2026-01-05 10:00:00' }]);
    // The post already stored (game 2006's) stays as it was.
    expect(await rootQuery('SELECT game_id, user_id, text FROM Posts WHERE article_id = 200601')).toEqual([{ game_id: 2006, user_id: 2016, text: '<b>[dawn]</b>' }]);
    expect((await collectedAt(2007)).ago).toBeLessThan(60);
    expect(Number((await rootQuery<{ n: number }>("SELECT COUNT(*) AS n FROM Live_events WHERE game_id = 2007 AND kind = 'game'"))[0]!.n)).toBe(before + 1);
    // Collected now: no longer due.
    expect((await due()).map((g) => g.id)).not.toContain(2007);
  });

  it('collector_save_posts with nothing new still sets the time, and a last collection clears it', async () => {
    expect(await callProc('jobs', 'collector_save_posts', [2008, 0, '[]'])).toEqual([{ inserted: 0, already_stored: 0, unknown: null }]);
    expect((await collectedAt(2008)).ago).toBeLessThan(60);
    expect(await callProc('jobs', 'collector_save_posts', [2015, 1, '[]'])).toEqual([{ inserted: 0, already_stored: 0, unknown: null }]);
    expect((await collectedAt(2015)).at).toBeNull();
    expect((await due()).map((g) => g.id)).not.toContain(2015);
  });

  it('collector_save_posts refuses an unknown game and posts it can not read, and changes nothing', async () => {
    expect(await refusal(callProc('jobs', 'collector_save_posts', [999999, 0, '[]']))).toBe('game_not_found');
    for (const bad of ['{"article_id":1}', 'not json', JSON.stringify([{ user_name: 'Jc Ann', time_stamp: '2026-01-05 10:00:00', text: 'x' }]),
      JSON.stringify([post(200790, 'Jc Ann', { time_stamp: null })]), JSON.stringify([post(200791, 'Jc Ann', { text: null })])]) {
      expect(await refusal(callProc('jobs', 'collector_save_posts', [2011, 0, bad]))).toBe('bad_posts');
    }
    expect(await rootQuery('SELECT COUNT(*) AS n FROM Posts WHERE game_id = 2011')).toEqual([{ n: 0 }]);
    expect((await collectedAt(2011)).ago).toBeGreaterThanOrEqual(60);
  });

  it('collector_rescan: a running game is due now; a stopped one gets one last collection', async () => {
    expect(await callProc('jobs', 'collector_rescan', [2007])).toEqual([{ queued: 1 }]);
    expect((await collectedAt(2007)).at).toBeNull();
    expect(await callProc('jobs', 'collector_rescan', [2016])).toEqual([{ queued: 1 }]);
    expect((await due()).filter((g) => g.id === 2007 || g.id === 2016).map((g) => [g.id, g.final])).toEqual([[2007, 0], [2016, 1]]);
    expect(await callProc('jobs', 'collector_rescan', [2017])).toEqual([{ queued: 0 }]);
    expect(await refusal(callProc('jobs', 'collector_rescan', [999999]))).toBe('game_not_found');
  });

  it('a round for one game: the thread from the newest stored post, saved, then the vote scan', async () => {
    const asked: [number, number][] = [];
    const scanned: number[] = [];
    const log: string[] = [];
    const deps: CollectDeps = {
      fetchThread: async (thread, min) => {
        asked.push([thread, min]);
        return `<?xml version="1.0" encoding="utf-8"?><thread id="${thread}" numarticles="3"><subject>x</subject><articles>
          <article id="200601" username="Jc Mod" postdate="2026-01-05T09:00:00-06:00" numedits="0"><body>&lt;b&gt;[dawn]&lt;/b&gt;</body></article>
          <article id="200605" username="Jc Ann" postdate="2026-01-05T09:30:00-06:00" numedits="1"><body>&lt;b&gt;[vote Jc Bob]&lt;/b&gt;</body></article>
          <article id="200606" username="Jc Stranger" postdate="2026-01-05T09:40:00-06:00" numedits="0"><body>hi</body></article>
        </articles></thread>`;
      },
      scanVotes: async (gameId) => {
        scanned.push(gameId);
        return { updatedTally: 0 };
      },
      log: (line) => log.push(line),
    };
    const r = await collectRound(deps, 2006);
    expect(asked).toEqual([[92006, 200601]]);
    expect(r.games).toEqual([
      { gameId: 2006, final: false, fetched: true, found: 2, inserted: 1, alreadyStored: 0, unknown: [200606], unreadable: 0, tallyWaiting: false },
    ]);
    expect(scanned).toEqual([2006]);
    expect(await rootQuery("SELECT article_id, user_id, DATE_FORMAT(time_stamp, '%Y-%m-%d %H:%i:%s') AS t, text, num_edits FROM Posts WHERE game_id = 2006 ORDER BY article_id")).toEqual([
      { article_id: 200601, user_id: 2016, t: '2026-01-05 09:00:00', text: '<b>[dawn]</b>', num_edits: 0 },
      { article_id: 200605, user_id: 2017, t: '2026-01-05 09:30:00', text: '<b>[vote Jc Bob]</b>', num_edits: 1 },
    ]);
    expect(log).toContain('[collect] game 2006: post 200606 skipped: its BGG name has no account');
  });
});
