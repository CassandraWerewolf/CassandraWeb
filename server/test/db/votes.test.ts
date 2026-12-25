// The vote scan against the database (phase 6, step 2): the procedures in
// sql/procedures/votes and sql/procedures/collector, and the runner
// src/jobs/votes.ts that drives them. Test data: games 2001-2004 (fixtures.sql,
// the jobs section).
import { describe, expect, it } from 'vitest';
import { callProc, ProcRefusal } from '../../src/db/callProc.ts';
import { NEW_VOTE_SCAN, PERL_VOTE_SCAN, runVoteScan } from '../../src/jobs/votes.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

interface VoteRow {
  article_id: number;
  day: number;
  voter: number;
  votee: number | null;
  type: string;
  misc: string;
  valid: number;
  edited: number;
}

const votes = (game: number) =>
  rootQuery<VoteRow>(
    'SELECT article_id, day, voter, votee, type, misc, valid, edited FROM Votes WHERE game_id = ? ORDER BY id',
    [game],
  );
const gameRow = async (game: number) =>
  (
    await rootQuery<{ phase: string; day: number; updated_tally: number; votes_scanned_to: number | null }>(
      'SELECT phase, day, updated_tally, votes_scanned_to FROM Games WHERE id = ?',
      [game],
    )
  )[0]!;
const liveEvents = async (game: number) =>
  Number((await rootQuery<{ n: number }>("SELECT COUNT(*) AS n FROM Live_events WHERE game_id = ? AND kind = 'game'", [game]))[0]!.n);

describe.runIf(withFixtures)('the vote scan', () => {
  useCallProc();

  it('votes_scan_people lists the moderators, then every holder by seat', async () => {
    const rows = await callProc<{ kind: string; seat_id: number | null; holder_number: number | null; is_current: number | null; user_id: number; started_at: string | null; signer_id: number | null }>(
      'jobs',
      'votes_scan_people',
      [2001],
    );
    expect(rows.map((r) => [r.kind, r.seat_id, r.holder_number, r.is_current, r.user_id, r.signer_id])).toEqual([
      ['moderator', null, null, null, 2001, null],
      ['holder', 200101, 1, 1, 2002, 2002],
      ['holder', 200102, 1, 1, 2003, 2003],
      ['holder', 200103, 1, 1, 2004, 2004],
      ['holder', 200104, 1, 0, 2005, 2005],
      ['holder', 200104, 2, 1, 2007, 2005],
      ['holder', 200105, 1, 1, 2006, 2006],
    ]);
    // Times arrive as UTC (callProc): 12:00 US Central in January is 18:00 UTC.
    expect(rows.find((r) => r.user_id === 2007)?.started_at).toBe('2026-01-02T18:00:00Z');
  });

  it('votes_scan_posts pages through the posts of players and moderators only', async () => {
    const first = await callProc<{ article_id: number }>('jobs', 'votes_scan_posts', [2001, null, 4]);
    expect(first.map((p) => p.article_id)).toEqual([200101, 200102, 200103, 200104]);
    const rest = await callProc<{ article_id: number }>('jobs', 'votes_scan_posts', [2001, 200104, 100]);
    // 200110 is by someone with no part in the game.
    expect(rest.map((p) => p.article_id)).toEqual([200105, 200106, 200107, 200108, 200109]);
  });

  it('votes_nicknames lists the nicknames with their players', async () => {
    const rows = await callProc<{ nickname: string; name: string }>('jobs', 'votes_nicknames', []);
    expect(rows).toContainEqual({ nickname: 'jvb', name: 'Jv Bravo' });
  });

  it('skips a game with no vote counter', async () => {
    const r = await runVoteScan(2003);
    expect(r.skipped).toBe('no_vote_counter');
    expect(await votes(2003)).toEqual([]);
    expect((await gameRow(2003)).votes_scanned_to).toBeNull();
  });

  it('scans a day of a new game and saves it all', async () => {
    const r = await runVoteScan(2001, { options: NEW_VOTE_SCAN });
    expect(r).toMatchObject({ posts: 9, stoppedAt: null, phase: 'night', day: 1, updatedTally: 1, votesScannedTo: 200109 });

    expect(await votes(2001)).toEqual([
      { article_id: 200102, day: 1, voter: 2002, votee: 2003, type: 'vote', misc: '', valid: 1, edited: 0 },
      // A nickname.
      { article_id: 200103, day: 1, voter: 2004, votee: 2003, type: 'vote', misc: '', valid: 1, edited: 0 },
      // The seat's former holder, before the hand-over: counts for the seat.
      { article_id: 200104, day: 1, voter: 2007, votee: 2004, type: 'vote', misc: '', valid: 1, edited: 0 },
      { article_id: 200105, day: 1, voter: 2007, votee: null, type: 'vote', misc: 'nightfall', valid: 1, edited: 0 },
      // The comma stays in the text (fixComma). The space after "vote" stays too, as in the Perl.
      { article_id: 200106, day: 1, voter: 2003, votee: null, type: 'vote', misc: 'unknown: qqqq, zzzz', valid: 0, edited: 0 },
    ]);
    const tally = await rootQuery<{ voter: number; votee: number | null; nightfall: number }>(
      'SELECT voter, votee, nightfall FROM Tally WHERE game_id = 2001 ORDER BY id',
    );
    expect(tally).toEqual([
      { voter: 2002, votee: 2003, nightfall: 0 },
      { voter: 2004, votee: 2003, nightfall: 0 },
      { voter: 2007, votee: 2004, nightfall: 1 },
    ]);

    expect(await rootQuery('SELECT phase, day, change_time, article_id FROM Game_day_log WHERE game_id = 2001 ORDER BY id')).toEqual([
      { phase: 'day', day: 1, change_time: '2026-01-02 09:00:00', article_id: 200101 },
      { phase: 'night', day: 1, change_time: '2026-01-02 14:00:00', article_id: 200108 },
    ]);

    // Deaths: the day kill is dated the night before; the night kill is that day's.
    expect(await rootQuery('SELECT id, death_phase, death_day, loc_id, phys_moves FROM Seats WHERE game_id = 2001 ORDER BY id')).toEqual([
      { id: 200101, death_phase: 'Day', death_day: 1, loc_id: null, phys_moves: 0 },
      { id: 200102, death_phase: null, death_day: null, loc_id: null, phys_moves: 0 },
      { id: 200103, death_phase: null, death_day: null, loc_id: null, phys_moves: 0 },
      { id: 200104, death_phase: null, death_day: null, loc_id: null, phys_moves: 0 },
      { id: 200105, death_phase: 'Night', death_day: 0, loc_id: null, phys_moves: 0 },
    ]);
    // The day-killed seat was in the hall: its items stay there, with a corpse.
    expect(await rootQuery('SELECT name, seat_id, user_id, loc_id, mobility FROM Items WHERE game_id = 2001 ORDER BY id')).toEqual([
      { name: 'Jv lamp', seat_id: null, user_id: null, loc_id: 2001, mobility: 'nonphys' },
      { name: "Jv Echo's corpse", seat_id: null, user_id: null, loc_id: 2001, mobility: 'heavy' },
    ]);
    // The order aimed at "today's day kill victim" now aims at the night kill.
    expect(await rootQuery('SELECT target_id, target_daykill FROM Game_orders WHERE id = 2001')).toEqual([
      { target_id: 2002, target_daykill: 0 },
    ]);
    expect(await liveEvents(2001)).toBe(1);
  });

  it('reads nothing twice: a second scan with no new posts changes nothing', async () => {
    const before = await votes(2001);
    const r = await runVoteScan(2001);
    expect(r).toMatchObject({ posts: 0, writes: 0, votesScannedTo: 200109 });
    expect(await votes(2001)).toEqual(before);
    expect(await liveEvents(2001)).toBe(1);
  });

  it('with no new posts, a tally that waits (a recount, a failed post) is still reported, so it gets posted', async () => {
    const t = (await rootQuery<{ t: number }>('SELECT updated_tally AS t FROM Games WHERE id = 2001'))[0]!.t;
    await rootQuery('UPDATE Games SET updated_tally = 1 WHERE id = 2001');
    expect(await runVoteScan(2001)).toMatchObject({ posts: 0, updatedTally: 1 });
    await rootQuery('UPDATE Games SET updated_tally = 0 WHERE id = 2001');
    expect(await runVoteScan(2001)).toMatchObject({ posts: 0, updatedTally: 0 });
    await rootQuery('UPDATE Games SET updated_tally = ? WHERE id = 2001', [t]);
  });

  it('skips an empty post and moves on; a vote at night is not saved', async () => {
    await rootQuery(
      `INSERT INTO Posts (article_id, game_id, user_id, time_stamp, text) VALUES
         (200111,2001,2003,'2026-01-02 16:00:00',' '),
         (200112,2001,2003,'2026-01-02 16:10:00','<b>[vote Jv Charlie]</b>')`,
    );
    const r = await runVoteScan(2001);
    expect(r).toMatchObject({ posts: 2, events: 1, writes: 0, stoppedAt: null, votesScannedTo: 200112 });
    expect((await votes(2001)).length).toBe(5);
    // Nothing changed but the scan place: no live event.
    expect(await liveEvents(2001)).toBe(1);
  });

  it('refuses a save when the game moved on since the scan read it, and saves nothing', async () => {
    const g = await gameRow(2001);
    const vote = JSON.stringify([
      { kind: 'vote', article_id: 200112, day: 1, voter: 2003, votee: 2004, type: 'vote', misc: '', valid: 1, edited: 0 },
    ]);
    const refusal = (args: unknown[]) => callProc('jobs', 'votes_scan_apply', args as never).catch((e: unknown) => e);
    for (const args of [
      [2001, 200109, 200112, g.day, g.phase, vote], // another scan saved first
      [2001, g.votes_scanned_to, 200112, g.day, 'day', vote], // the phase changed
      [2001, g.votes_scanned_to, 200112, g.day + 1, g.phase, vote], // the day changed
    ]) {
      const e = await refusal(args);
      expect(e).toBeInstanceOf(ProcRefusal);
      expect((e as ProcRefusal).code).toBe('scan_conflict');
    }
    const bad = await refusal([2001, g.votes_scanned_to, 200112, g.day, g.phase, JSON.stringify([...JSON.parse(vote), { kind: 'nope' }])]);
    expect((bad as ProcRefusal).code).toBe('bad_write');
    const back = await refusal([2001, g.votes_scanned_to, 200111, g.day, g.phase, '[]']);
    expect((back as ProcRefusal).code).toBe('bad_range');
    expect((await refusal([9999, null, 1, 0, 'night', '[]']) as ProcRefusal).code).toBe('game_not_found');
    // The refused batch's vote was rolled back with it.
    expect((await votes(2001)).length).toBe(5);
    expect(await gameRow(2001)).toEqual(g);
  });

  it('scans as the Perl did: no former holder, the comma bug, no death without a game number', async () => {
    const r = await runVoteScan(2002, { options: PERL_VOTE_SCAN });
    expect(r).toMatchObject({ posts: 5, stoppedAt: null, phase: 'day', day: 1, votesScannedTo: 200205 });
    expect(await votes(2002)).toEqual([
      { article_id: 200202, day: 1, voter: 2002, votee: 2003, type: 'vote', misc: '', valid: 1, edited: 0 },
      // Split on commas: the text loses its end, and " zzzz" landed in valid (0).
      { article_id: 200204, day: 1, voter: 2003, votee: null, type: 'vote', misc: 'unknown: qqqq', valid: 0, edited: 0 },
    ]);
    expect(await rootQuery('SELECT death_phase, loc_id FROM Seats WHERE id = 200204')).toEqual([{ death_phase: null, loc_id: 2002 }]);
  });

  it('as the Perl did: an empty post stops the scan, nothing is saved and the next scan starts after it', async () => {
    await rootQuery(
      `INSERT INTO Posts (article_id, game_id, user_id, time_stamp, text) VALUES
         (200206,2002,2002,'2026-01-02 14:00:00','<b>[vote Jv Echo]</b>'),
         (200207,2002,2003,'2026-01-02 14:10:00',''),
         (200208,2002,2003,'2026-01-02 14:20:00','<b>[vote Jv Alpha]</b>')`,
    );
    const r = await runVoteScan(2002, { options: PERL_VOTE_SCAN });
    expect(r).toMatchObject({ posts: 3, writes: 0, stoppedAt: 200207, votesScannedTo: 200208 });
    expect((await votes(2002)).length).toBe(2);
  });

  it('collector_reset_game deletes what was collected and sets the game back to night 0', async () => {
    const [row] = await callProc('jobs', 'collector_reset_game', [2004]);
    expect(row).toEqual({ posts: 2, votes: 1, tally: 1, day_log: 1, seats: 1 });
    expect(await gameRow(2004)).toMatchObject({ phase: 'night', day: 0, votes_scanned_to: null });
    expect(await rootQuery('SELECT death_phase, death_day FROM Seats WHERE game_id = 2004 ORDER BY id')).toEqual([
      { death_phase: null, death_day: null },
      { death_phase: null, death_day: null },
    ]);
    // Game 2004 isn't running: the collector fetches its thread once more.
    expect(await rootQuery('SELECT posts_collected_at IS NOT NULL AS due FROM Games WHERE id = 2004')).toEqual([{ due: 1 }]);
    expect(await rootQuery('SELECT COUNT(*) AS n FROM Posts WHERE game_id = 2004')).toEqual([{ n: 0 }]);
    expect((await callProc('jobs', 'collector_reset_game', [9999]).catch((e: unknown) => e) as ProcRefusal).code).toBe('game_not_found');
  });
});
