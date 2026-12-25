// The tally builder and Cassandra's post text (src/votes/tally.ts).
import { describe, expect, it } from 'vitest';
import { bggClock, dayTally, gameTally, NEW_TALLY, PERL_TALLY, tallyLinesText, tallyPostText, type TallyRow } from '../../src/votes/tally.ts';

const row = (voteCount: number, voterId: number, voteeId: number | null, extra: Partial<TallyRow> = {}): TallyRow => ({
  day: 1,
  voteCount,
  voterId,
  voter: `V${voterId}`,
  voterRank: voterId,
  voteeId,
  votee: voteeId === null ? null : `P${voteeId}`,
  misc: null,
  unvote: false,
  nightfall: false,
  ...extra,
});

describe('dayTally by votee', () => {
  // P1: votes 1 and 6; P2: votes 2 and 3; P3: vote 4 then taken back; P4: vote 5.
  const rows = [
    row(1, 11, 1),
    row(2, 12, 2),
    row(3, 13, 2),
    row(4, 14, 3, { unvote: true }),
    row(5, 15, 4),
    row(6, 16, 1, { nightfall: true }),
  ];

  it('lhv: a tie goes to the line whose earliest standing vote came first', () => {
    const t = dayTally(1, rows, [], 'lhv');
    expect(t.byVotee.map((l) => [l.name, l.count])).toEqual([['P1', 2], ['P2', 2], ['P4', 1], ['P3', 0]]);
  });

  it('lhlv: a tie goes to the line whose latest standing vote came first', () => {
    const t = dayTally(1, rows, [], 'lhlv');
    expect(t.byVotee.map((l) => l.name)).toEqual(['P2', 'P1', 'P4', 'P3']);
  });

  it('lines with no standing vote come in user id order, non-player votes first', () => {
    const t = dayTally(1, [row(1, 11, 9, { unvote: true }), row(2, 12, 3, { unvote: true }), row(3, 13, null, { misc: 'No Kill', unvote: true })], [], 'lhv');
    expect(t.byVotee.map((l) => l.name)).toEqual(['No Kill', 'P3', 'P9']);
  });

  it('non-player votes: one line per text (the fix), or all in one named after the first (the old way)', () => {
    const r = [row(1, 11, null, { misc: 'nightfall' }), row(2, 12, null, { misc: 'No Kill' }), row(3, 13, null, { misc: 'nightfall' })];
    expect(dayTally(1, r, [], 'lhv', NEW_TALLY).byVotee.map((l) => [l.name, l.count])).toEqual([['nightfall', 2], ['No Kill', 1]]);
    expect(dayTally(1, r, [], 'lhv', PERL_TALLY).byVotee.map((l) => [l.name, l.count])).toEqual([['nightfall', 3]]);
  });

  it('the text: struck-through taken-back votes, * for nightfall', () => {
    const t = dayTally(1, rows, [], 'lhv');
    expect(tallyLinesText(t.byVotee)).toBe(
      '[b]P1[/b] - 2 - V11(1), V16*(6)\n[b]P2[/b] - 2 - V12(2), V13(3)\n[b]P4[/b] - 1 - V15(5)\n[b]P3[/b] - 0 - [-]V14(4)[/-]\n',
    );
  });
});

describe('dayTally by voter', () => {
  it('voters by rank (the database collation), counting taken-back votes', () => {
    const t = dayTally(1, [row(1, 12, 1, { voterRank: 2 }), row(2, 11, 2, { voterRank: 1, unvote: true }), row(3, 11, 1, { voterRank: 1 })], [], 'lhv');
    expect(t.byVoter.map((l) => [l.name, l.count, l.votes.map((v) => v.name)])).toEqual([
      ['V11', 2, ['P2', 'P1']],
      ['V12', 1, ['P1']],
    ]);
  });
});

describe('gameTally', () => {
  it('newest day first, with each day its non-voters', () => {
    const days = gameTally([row(1, 11, 1), { ...row(1, 12, 1), day: 2 }], [{ day: 1, id: 13, name: 'V13' }], 'lhlv');
    expect(days.map((d) => [d.day, d.notVoting.map((x) => x.name)])).toEqual([[2, []], [1, ['V13']]]);
  });
});

describe('the post', () => {
  it('bggClock is TIME_FORMAT %l:%i %p', () => {
    expect([bggClock('00:05:00'), bggClock('09:30:00'), bggClock('12:00:00'), bggClock('19:45:00')]).toEqual([
      '12:05 AM BGG',
      '9:30 AM BGG',
      '12:00 PM BGG',
      '7:45 PM BGG',
    ]);
  });

  it('no votes, no players, no times: N/A and an empty count, as the Perl printed', () => {
    const text = tallyPostText({ tieBreak: 'lhlv', living: 0, seats: 0, lynchTime: null, naDeadline: '08:00:00' }, dayTally(3, [], [], 'lhlv'));
    expect(text).toBe(
      '[color=darkblue][b]VOTE TALLY[/b]\n\nPlayer () - # - Voted by\n\n' +
        '\nNot Voting: N/A\n' +
        "\n\nNightfall votes are denoted by an '*' after the player's name.\n\n" +
        'Your Moderator has chosen to use the [b]Longest Held Last Vote[/b] method for a tiebreaker - This is just for Cassandra system, and there may be a different tiebreaker specified by your Moderator in the ruleset.\n' +
        '\nDawn is at [b] 8:00 AM BGG [/b][/color]' +
        '\n---------------------\n\n' +
        'g{[b]INVERTED TALLY[/b]\n\nVoter - # - Voted on\n\n\nNot Voting: N/A\n}g',
    );
  });
});
