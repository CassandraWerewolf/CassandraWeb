// The vote scan runner's pure parts (src/jobs/votes.ts); the database side is
// test/db/votes.test.ts.
import { describe, expect, it } from 'vitest';
import { isLiving, looseTinyint, NEW_VOTE_SCAN, PERL_VOTE_SCAN, scanInput, writesJson } from '../../src/jobs/votes.ts';
import type { Write } from '../../src/votes/apply.ts';

describe('isLiving', () => {
  it('follows the Perl: no death phase, and no death day (0 counts as none)', () => {
    expect(isLiving(null, null, false)).toBe(true);
    expect(isLiving('', 0, false)).toBe(true);
    expect(isLiving('Day', 2, false)).toBe(false);
    expect(isLiving('', 3, false)).toBe(false);
    expect(isLiving('Alive', null, false)).toBe(false);
  });

  it('counts a seat marked Alive when aliveIsLiving is on', () => {
    expect(isLiving('Alive', null, true)).toBe(true);
    expect(isLiving('Night', 1, true)).toBe(false);
  });
});

describe('looseTinyint', () => {
  it('stores text as the old database did without strict mode', () => {
    expect(looseTinyint(1)).toBe(1);
    expect(looseTinyint('0')).toBe(0);
    expect(looseTinyint(' zzzz')).toBe(0);
    expect(looseTinyint('')).toBe(0);
    expect(looseTinyint(' 1abc')).toBe(1);
    expect(looseTinyint('2.5')).toBe(3);
    expect(looseTinyint('999')).toBe(127);
    expect(looseTinyint(null)).toBeNull();
  });
});

describe('writesJson', () => {
  const vote = (valid: number | string | null, edited: number | string | null): Write => ({
    kind: 'vote',
    articleId: 7,
    day: 1,
    voter: 2,
    votee: null,
    type: 'vote',
    misc: 'unknown:x',
    valid,
    edited,
  });
  const death: Write = { kind: 'death', votee: 3, deathPhase: 'night', deathDay: 0 };
  const main = { number: 12, status: 'In Progress' };
  const sub = { number: null, status: 'Sub-Thread' };

  it('sends snake_case fields in order', () => {
    const json = writesJson([{ kind: 'reset_moves' }, { kind: 'game_set', phase: 'day', day: 1, updatedTally: 0 }, vote(1, 0)], NEW_VOTE_SCAN, main);
    expect(JSON.parse(json)).toEqual([
      { kind: 'reset_moves' },
      { kind: 'game_set', phase: 'day', day: 1, updated_tally: 0 },
      { kind: 'vote', article_id: 7, day: 1, voter: 2, votee: null, type: 'vote', misc: 'unknown:x', valid: 1, edited: 0 },
    ]);
  });

  it("sends a death's seat and a close (seatTurns)", () => {
    const json = writesJson([{ ...death, seat: 44 }, { kind: 'close', day: 2, voter: 3 }], NEW_VOTE_SCAN, main);
    expect(JSON.parse(json)).toEqual([
      { kind: 'death', votee: 3, death_phase: 'night', death_day: 0, seat: 44 },
      { kind: 'close', day: 2, voter: 3 },
    ]);
  });

  it('Perl mode: loose values, a vote the old insert refused is dropped, no death without a game number', () => {
    const json = writesJson([vote(' y', '0'), vote(null, '0'), death], PERL_VOTE_SCAN, sub);
    expect(JSON.parse(json)).toEqual([
      { kind: 'vote', article_id: 7, day: 1, voter: 2, votee: null, type: 'vote', misc: 'unknown:x', valid: 0, edited: 0 },
    ]);
    expect(JSON.parse(writesJson([death], PERL_VOTE_SCAN, main))).toHaveLength(1);
  });

  it('a death in a sub-thread follows subThreadDeaths; text values are a bug', () => {
    const numberedSub = { number: 12, status: 'Sub-Thread' };
    const saved = (opts: typeof NEW_VOTE_SCAN, game: { number: number | null; status: string }) =>
      (JSON.parse(writesJson([death], opts, game)) as unknown[]).length;
    expect(saved(NEW_VOTE_SCAN, main)).toBe(1);
    expect([saved(NEW_VOTE_SCAN, sub), saved(NEW_VOTE_SCAN, numberedSub)]).toEqual([0, 0]); // 'never'
    expect([saved(PERL_VOTE_SCAN, sub), saved(PERL_VOTE_SCAN, numberedSub)]).toEqual([0, 1]); // 'numbered'
    const always = { ...NEW_VOTE_SCAN, subThreadDeaths: 'always' as const };
    expect([saved(always, sub), saved(always, numberedSub)]).toEqual([1, 1]);
    expect(() => writesJson([vote('1', 0)], NEW_VOTE_SCAN, main)).toThrow(/must be numbers/);
  });
});

describe('scanInput', () => {
  const game = {
    game_id: 1,
    number: 1,
    status: 'In Progress',
    auto_vt: 'lhlv',
    vote_by_alias: 'Yes',
    allow_nightfall: 'No',
    allow_nolynch: 'Yes',
    phase: 'day',
    day: 1,
    phys_reset_moves: 'none',
    votes_scanned_to: null,
    updated_tally: 0,
  };
  const holder = (seat: number, n: number, current: number, user: number, death: string | null, started: string | null = null) => ({
    kind: 'holder' as const,
    seat_id: seat,
    holder_number: n,
    is_current: current,
    user_id: user,
    name: `U${user}`,
    alias: n === 1 ? null : `A${user}`,
    death_phase: death,
    death_day: death ? 1 : null,
    started_at: started,
    signer_id: user,
  });

  it('builds the living players, moderators and every seat', () => {
    const input = scanInput(
      game,
      [
        { kind: 'moderator', seat_id: null, holder_number: null, is_current: null, user_id: 9, name: 'Mod', alias: null, death_phase: null, death_day: null, started_at: null, signer_id: null },
        holder(11, 1, 1, 5, null),
        holder(12, 1, 0, 3, null),
        holder(12, 2, 1, 4, null, '2026-01-02T18:00:00Z'),
        holder(13, 1, 1, 2, 'Day'),
      ],
      [{ nickname: 'u5', name: 'U5' }],
      [{ article_id: 100, user_id: 5, time_stamp: '2026-01-02T15:00:00Z', text: 'x', num_edits: 0 }],
      false,
    );
    expect(input.game).toEqual({ voteByAlias: true, allowNightfall: false, allowNoKill: true });
    expect(input.moderators).toEqual([{ userId: 9, name: 'Mod' }]);
    expect(input.living).toEqual([
      { userId: 4, name: 'U4', alias: 'A4' },
      { userId: 5, name: 'U5', alias: null },
    ]);
    expect(input.seats).toEqual([
      { seatId: 11, living: true, holders: [{ userId: 5, name: 'U5', startedAt: null }] },
      {
        seatId: 12,
        living: true,
        holders: [
          { userId: 3, name: 'U3', startedAt: null },
          { userId: 4, name: 'U4', startedAt: Date.parse('2026-01-02T18:00:00Z') },
        ],
      },
      { seatId: 13, living: false, holders: [{ userId: 2, name: 'U2', startedAt: null }] },
    ]);
    expect(input.nicknames).toEqual([{ abbrev: 'u5', name: 'U5' }]);
    expect(input.posts).toEqual([{ articleId: 100, userId: 5, time: Date.parse('2026-01-02T15:00:00Z'), text: 'x', numEdits: 0 }]);
  });
});
