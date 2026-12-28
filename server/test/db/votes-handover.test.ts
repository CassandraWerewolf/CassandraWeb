// The vote scan across seat hand-overs (phase 6, step 6e). Votes and the
// tally are kept by person; a hand-over moves the seat's rows from the old
// holder to the new one (seat_votes_move, step 5.5b). Scanning as the game
// goes (scan, hand-over, scan) must end where one scan of all the posts ends
// once the hand-overs are known: the same Votes and Tally rows.
//
// Game 2022: two hand-overs of one seat (Ben to Dan to Fay). Game 2023: a
// player whose own seat is dead steps into a second seat (allowed since
// 5.5b; the old site refused anyone already in the game). Its hand-over
// closes the dead seat's open vote (seat_handover, rebuild/classic c54e0ba),
// and the scan does the same where it reads past that moment; a kill goes to
// the seat the named player held when it was posted (the scanner's
// `seatTurns`, Todd 2026-12-24, options A and B). A scan from the start then
// matches the game but for one field (below).
// Test data: users 2026-2031, games 2022-2023 (fixtures.sql, the jobs section).
import { describe, expect, it } from 'vitest';
import { callProc } from '../../src/db/callProc.ts';
import { NEW_VOTE_SCAN, runVoteScan } from '../../src/jobs/votes.ts';
import { rootQuery, useCallProc, withFixtures } from './helpers.ts';

const U = { mod: 2026, ann: 2027, ben: 2028, cal: 2029, dan: 2030, fay: 2031 } as const;
type Post = readonly [number, number, string, string];

async function addPosts(game: number, list: readonly Post[]) {
  for (const [article, user, time, text] of list) {
    await rootQuery('INSERT INTO Posts (article_id, game_id, user_id, time_stamp, text, num_edits) VALUES (?, ?, ?, ?, ?, 0)', [
      article, game, user, `2026-01-05 ${time}:00`, text,
    ]);
  }
}

async function handOver(game: number, seat: number, to: number, at: string) {
  await callProc('player', 'seat_handover', [U.mod, game, seat, to, 'Day', 1, 0]);
  // Taken at that time of the game's day (the posts are dated then).
  await rootQuery('UPDATE Players SET started_at = ? WHERE seat_id = ? AND user_id = ?', [`2026-01-05 ${at}:00`, seat, to]);
}

const scan = (game: number) => runVoteScan(game, { options: NEW_VOTE_SCAN });

async function snapshot(game: number) {
  const votes = await rootQuery('SELECT article_id, day, voter, votee, type, misc, valid, edited FROM Votes WHERE game_id = ? ORDER BY article_id, id', [game]);
  const tally = await rootQuery(
    `SELECT day, voter, votee, vote_article, vote_count, unvote, unvote_article, nightfall, nightfall_article, misc
       FROM Tally WHERE game_id = ? ORDER BY day, vote_article, voter`,
    [game],
  );
  const state = await rootQuery('SELECT phase, day, votes_scanned_to FROM Games WHERE id = ?', [game]);
  const deaths = await rootQuery('SELECT id, death_phase, death_day FROM Seats WHERE game_id = ? ORDER BY id', [game]);
  return { votes, tally, state, deaths };
}

/** The same posts, scanned once from the start with the hand-overs known. */
async function rescanFromStart(game: number) {
  await rootQuery('DELETE FROM Tally WHERE game_id = ?', [game]);
  await rootQuery('DELETE FROM Votes WHERE game_id = ?', [game]);
  await rootQuery('DELETE FROM Game_day_log WHERE game_id = ?', [game]);
  await rootQuery("UPDATE Games SET phase = 'night', day = 0, votes_scanned_to = NULL, updated_tally = 0 WHERE id = ?", [game]);
  await rootQuery('UPDATE Seats SET death_phase = NULL, death_day = NULL WHERE game_id = ?', [game]);
  await scan(game);
}

describe.runIf(withFixtures)('the vote scan across seat hand-overs', () => {
  useCallProc();

  it('a seat handed over twice: scanning as the game goes ends where one scan of all the posts ends', async () => {
    const G = 2022;
    await addPosts(G, [
      [202201, U.mod, '09:00', '<b>[dawn]</b>'],
      [202202, U.ann, '09:10', '<b>[vote Jh Ben]</b>'],
      [202203, U.ben, '09:20', '<b>[vote Jh Cal]</b>'],
      [202204, U.cal, '09:25', '<b>[vote Jh Ann]</b>'],
    ]);
    await scan(G);
    await handOver(G, 202202, U.dan, '09:40');
    await addPosts(G, [
      [202206, U.dan, '09:50', '<b>[vote Jh Ann]</b>'],
      [202207, U.cal, '10:00', '<b>[vote Jh Ben]</b>'], // the seat's old name
      [202208, U.ben, '10:05', '<b>[vote Jh Cal]</b>'], // Ben no longer holds it: skipped
    ]);
    await scan(G);
    await handOver(G, 202202, U.fay, '10:10');
    await addPosts(G, [
      [202209, U.fay, '10:20', '<b>[vote Jh Cal]</b>'],
      [202210, U.ann, '10:30', '<b>[vote Jh Fay]</b>'],
      [202211, U.cal, '10:40', '<b>[vote Jh Dan]</b>'], // a former holder's name
    ]);
    await scan(G);
    const asPlayed = await snapshot(G);
    await rescanFromStart(G);
    const allAtOnce = await snapshot(G);

    expect(asPlayed.votes.length).toBeGreaterThan(6);
    expect(asPlayed).toEqual(allAtOnce);
    // The seat's votes, cast and received, are Fay's now.
    const byArticle = new Map(asPlayed.votes.map((v) => [Number(v.article_id), v]));
    expect(byArticle.get(202202)).toMatchObject({ voter: U.ann, votee: U.fay });
    expect(byArticle.get(202203)).toMatchObject({ voter: U.fay, votee: U.cal });
    expect(byArticle.get(202206)).toMatchObject({ voter: U.fay, votee: U.ann });
    expect(byArticle.get(202207)).toMatchObject({ voter: U.cal, votee: U.fay });
    expect(byArticle.get(202211)).toMatchObject({ voter: U.cal, votee: U.fay });
    expect(byArticle.has(202208)).toBe(false);
  });

  it("a dead player stepping into a second seat: the kill stays on the seat held then, and the dead seat's vote is closed", async () => {
    const G = 2023;
    await addPosts(G, [
      [202301, U.mod, '09:00', '<b>[dawn]</b>'],
      [202302, U.ann, '09:10', '<b>[vote Jh Ben]</b>'],
      [202303, U.ben, '09:20', '<b>[vote Jh Cal]</b>'],
      [202304, U.dan, '09:25', '<b>[vote Jh Ann]</b>'],
      [202305, U.mod, '09:30', '<b>[killed Jh Dan]</b>'],
    ]);
    await scan(G);
    // Dan, dead in his own seat 202304, takes Ben's seat 202302.
    await handOver(G, 202302, U.dan, '09:40');
    await addPosts(G, [[202306, U.dan, '09:50', '<b>[vote Jh Cal]</b>']]);
    await scan(G);
    const asPlayed = await snapshot(G);
    await rescanFromStart(G);
    const allAtOnce = await snapshot(G);

    const tallyOf = (snap: typeof asPlayed, article: number) => snap.tally.find((t) => Number(t.vote_article) === article);
    for (const snap of [asPlayed, allAtOnce]) {
      // The kill, posted before Dan took Ben's seat, is on Dan's own seat.
      expect(snap.deaths).toEqual([
        { id: 202301, death_phase: null, death_day: null },
        { id: 202302, death_phase: null, death_day: null },
        { id: 202303, death_phase: null, death_day: null },
        { id: 202304, death_phase: 'Night', death_day: 0 },
      ]);
      // His dead seat's vote was closed when he took the seat, by no post.
      expect(tallyOf(snap, 202304)).toMatchObject({ voter: U.dan, votee: U.ann, unvote: 1, unvote_article: null });
      // He votes from the new seat.
      expect(tallyOf(snap, 202306)).toMatchObject({ voter: U.dan, votee: U.cal, unvote: 0 });
    }
    // One known difference (reported 2026-12-25): votes are kept by person,
    // so a scan from the start puts Ben's vote (202303, the seat's) under Dan
    // from the start, and Dan's own vote of 09:25 then closes it, while in
    // the game it stayed open until Dan's vote of 09:50.
    expect(tallyOf(asPlayed, 202303)).toMatchObject({ voter: U.dan, unvote: 1, unvote_article: 202306 });
    expect(tallyOf(allAtOnce, 202303)).toMatchObject({ voter: U.dan, unvote: 1, unvote_article: 202304 });
    const sameAs = (snap: typeof asPlayed) => ({
      ...snap,
      tally: snap.tally.map((t) => (Number(t.vote_article) === 202303 ? { ...t, unvote_article: 'differs' } : t)),
    });
    expect(sameAs(allAtOnce)).toEqual(sameAs(asPlayed));
  });
});
