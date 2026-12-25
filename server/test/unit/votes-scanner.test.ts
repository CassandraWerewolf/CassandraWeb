// The vote scanner's fixes and new rules (Todd, 2026-12-24), which the golden
// files can't show because the Perl never had them. The invented cases are
// shared with the golden files (votes-golden/scan.cases.json).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyEvents, handOff } from '../../src/votes/apply.ts';
import { NEW_SCAN, PERL_SCAN, perlLine, scanPosts, type ScanInput, type ScanOptions } from '../../src/votes/scanner.ts';
import { ms, scanInput, type ScanCase } from './votes-cases.ts';

const cases = JSON.parse(readFileSync(new URL('./votes-golden/scan.cases.json', import.meta.url), 'utf8')) as ScanCase[];
const byId = (id: string): ScanCase => {
  const c = cases.find((x) => x.id === id);
  if (!c) throw new Error(`no case ${id}`);
  return c;
};
/** article id -> votee (or misc when there is none) for each event. */
const votees = (c: ScanCase, options: ScanOptions): Record<number, number | string> =>
  Object.fromEntries(scanPosts(scanInput(c), options).events.map((e) => [e.articleId, e.votee ?? e.misc]));

describe('the option sets', () => {
  it('new games get every fix; the parity run none', () => {
    expect(NEW_SCAN).toEqual({ unicode: true, holderTimes: true, skipEmptyPosts: true, seatTurns: true });
    expect(PERL_SCAN).toEqual({ unicode: false, holderTimes: false, skipEmptyPosts: false, seatTurns: false });
  });
});

describe('accents (fix 1: Unicode text)', () => {
  const c = byId('accents');
  it('the Perl could not match an accented name or alias', () => {
    const perl = votees(c, { ...NEW_SCAN, unicode: false });
    expect(perl[5001]).toBe('unknown: jos&#xc3;&#xa9;');
    expect(perl[5004]).toBe('unknown: zo&#xc3;&#xab;');
  });
  it('Unicode mode matches them, exactly or fuzzily', () => {
    const got = votees(c, NEW_SCAN);
    expect(got[5001]).toBe(105); // [vote josé]
    expect(got[5002]).toBe(105); // [vote jose]
    expect(got[5003]).toBe(105); // [vote José]
    expect(got[5004]).toBe(101); // [vote zoë], an alias
    expect(got[5005]).toBe(101); // [vote zoe]
    expect(got[5007]).toBe(101); // [vote zoé]
  });
  it('an unknown name keeps its real characters', () => {
    const input = scanInput(c);
    input.posts = [{ articleId: 1, userId: 102, time: 0, text: '<b>[vote zzzz ñ]</b>', numEdits: 0 }];
    expect(scanPosts(input, NEW_SCAN).events.map(perlLine)).toEqual(['1,102,,vote,unknown: zzzz ñ,0,0']);
  });
  it('escaped characters count as the characters', () => {
    const got = votees(byId('images, entities and markup'), NEW_SCAN);
    expect(got[6003]).toBe(106); // [vote cops &amp; robbers]
  });
});

describe('a comma in an unknown vote (fix 2)', () => {
  const c = byId('votes and unvotes');
  const event = scanPosts(scanInput(c), NEW_SCAN).events.find((e) => e.articleId === 1022);
  it('the scanner sees the whole text', () => {
    expect(event).toMatchObject({ votee: null, type: 'vote', misc: 'unknown: x,', valid: 0, edited: 0 });
  });
  it("the Perl's hand-off cut the text and shifted valid and edited", () => {
    const [handed] = handOff([event!], false);
    expect(handed).toMatchObject({ misc: 'unknown: x', valid: '', edited: '0' });
  });
  it('the fixed hand-off passes it unchanged', () => {
    const [handed] = handOff([event!], true);
    expect(handed).toMatchObject({ misc: 'unknown: x,', valid: 0, edited: 0 });
  });
});

describe("a former holder's posts (decision 2: hand-over times)", () => {
  const c = byId('replaced seats');
  it('with times, a post from before the hand-over counts for the seat', () => {
    const got = votees(c, NEW_SCAN);
    expect(got[4001]).toBe(102);
    expect(got[4009]).toBe(203);
  });
  it('without them (the parity run), it is skipped, as the Perl did on old data', () => {
    const got = votees(c, { ...NEW_SCAN, holderTimes: false });
    expect(got[4001]).toBeUndefined();
    expect(got[4009]).toBeUndefined();
    expect(got[4004]).toBe(101); // [vote eve]: a former holder's name still counts for the seat
  });
});

describe('an empty post (skipEmptyPosts)', () => {
  it('the Perl stopped there and nothing was saved', () => {
    const { events, stoppedAt } = scanPosts(scanInput(byId('an empty post stops the Perl')), PERL_SCAN);
    expect(stoppedAt).toBe(7004);
    expect(events.map((e) => e.articleId)).toEqual([7001, 7003]);
  });
  it('new games skip it and read on', () => {
    const { events, stoppedAt } = scanPosts(scanInput(byId('an empty post stops the Perl')), NEW_SCAN);
    expect(stoppedAt).toBeNull();
    expect(events.map((e) => e.articleId)).toEqual([7001, 7003, 7005]);
  });
});

describe('the day and night rules', () => {
  it('returns where the game ended up', () => {
    const c = byId('a moderator runs the day');
    const { events } = scanPosts(scanInput(c), PERL_SCAN);
    const result = applyEvents(c.start, handOff(events, true));
    expect({ phase: result.phase, day: result.day }).toEqual({ phase: 'day', day: 3 });
  });
  it('a vote at night is not saved', () => {
    const writes = applyEvents({ day: 2, phase: 'night', physResetMoves: null }, [
      { articleId: 1, voter: 101, votee: 102, type: 'vote', misc: '', valid: 1, edited: 0 },
    ]).writes;
    expect(writes).toEqual([]);
  });
});

describe('a player with two seats (seatTurns: options A and B, Todd 2026-12-24)', () => {
  // Seats 1 Ann (101), 2 Ben (102) then Dan (104) from 09:40, 3 Cal (103), 4 Dan.
  const MOD = 900;
  const post = (articleId: number, userId: number, time: string, text: string) => ({
    articleId, userId, time: ms(`2026-01-05 ${time}:00`), text: `<b>[${text}]</b>`, numEdits: 0,
  });
  const input = (posts: ScanInput['posts'], deadSeat4 = false): ScanInput => ({
    game: { voteByAlias: false, allowNightfall: false, allowNoKill: false },
    living: [
      { userId: 101, name: 'Ann', alias: null },
      { userId: 103, name: 'Cal', alias: null },
      { userId: 104, name: 'Dan', alias: null },
      ...(deadSeat4 ? [] : [{ userId: 104, name: 'Dan', alias: null }]),
    ],
    moderators: [{ userId: MOD, name: 'Mod' }],
    seats: [
      { seatId: 1, living: true, holders: [{ userId: 101, name: 'Ann', startedAt: null }] },
      { seatId: 2, living: true, holders: [{ userId: 102, name: 'Ben', startedAt: null }, { userId: 104, name: 'Dan', startedAt: ms('2026-01-05 09:40:00') }] },
      { seatId: 3, living: true, holders: [{ userId: 103, name: 'Cal', startedAt: null }] },
      { seatId: 4, living: !deadSeat4, holders: [{ userId: 104, name: 'Dan', startedAt: null }] },
    ],
    nicknames: [],
    posts,
  });
  const whole = [
    post(1, MOD, '09:00', 'dawn'),
    post(2, 101, '09:10', 'vote Ben'),
    post(3, 102, '09:20', 'vote Cal'),
    post(4, 104, '09:25', 'vote Ann'),
    post(5, MOD, '09:30', 'killed Dan'),
    post(6, 104, '09:35', 'vote Cal'), // dead, and not yet in seat 2: skipped
    post(7, 104, '09:50', 'vote Cal'),
  ];
  const lines = (i: ScanInput, o: ScanOptions = NEW_SCAN) => scanPosts(i, o).events.map(perlLine);

  it('a kill posted before the holder took the seat lands on the seat the named player held then', () => {
    const killed = scanPosts(input(whole), NEW_SCAN).events.find((e) => e.type === 'killed');
    expect(killed).toMatchObject({ articleId: 5, votee: 104, seat: 4 });
  });
  it("a kill naming a seat's former holder lands on that seat", () => {
    const killed = scanPosts(input([post(1, MOD, '09:00', 'dawn'), post(2, MOD, '09:30', 'killed Ben')]), NEW_SCAN).events.find((e) => e.type === 'killed');
    expect(killed).toMatchObject({ votee: 104, seat: 2 });
  });
  it('only the killed seat stops voting; the holder counts in the other seat from when they took it', () => {
    expect(lines(input(whole))).toEqual([
      `1,${MOD},,dawn,,1,0`,
      '2,101,104,vote,,1,0',
      '3,104,103,vote,,1,0', // Ben's post, for the seat
      '4,104,101,vote,,1,0', // Dan's own seat
      `5,${MOD},104,killed,,1,0`,
      '7,104,,close,,1,0', // B: at 09:40, before post 7
      '7,104,103,vote,,1,0',
    ]);
  });
  it('without seatTurns, the kill stopped the person, and their own post counted before they took the seat', () => {
    const got = lines(input(whole), { ...NEW_SCAN, seatTurns: false });
    expect(got).not.toContain('7,104,103,vote,,1,0');
    expect(got.some((l) => l.includes('close'))).toBe(false);
    expect(lines(input([post(1, 104, '09:35', 'vote Cal')], true), { ...NEW_SCAN, seatTurns: false })).toEqual(['1,104,103,vote,,1,0']);
  });
  it("A: a current holder's post from before they took the seat doesn't count", () => {
    expect(lines(input([post(1, 104, '09:35', 'vote Cal')], true))).toEqual(['1,104,,close,,1,0']); // no vote; B's close, at the scan's end
    expect(votees(byId('replaced seats'), NEW_SCAN)[4008]).toBeUndefined(); // Alice, two minutes before she took Eve's seat
    expect(votees(byId('replaced seats'), { ...NEW_SCAN, seatTurns: false })[4008]).toBe('unknown: charlie'); // counted
  });
  it('B: the close comes once, in the scan that passes the moment', () => {
    // A later scan (after the hand-over, which closed it then): nothing.
    expect(lines(input([post(7, 104, '09:50', 'vote Cal')], true))).toEqual(['7,104,103,vote,,1,0']);
    // A scan that ends before the moment: at its end.
    expect(lines(input([post(2, 101, '09:10', 'vote Cal')]))).toEqual(['2,101,103,vote,,1,0', '2,104,,close,,1,0']);
  });
  it('B: a close counts only by day', () => {
    const close = { articleId: 7, voter: 104, votee: null, type: 'close', misc: '', valid: 1, edited: 0 };
    expect(applyEvents({ day: 1, phase: 'day', physResetMoves: null }, [close]).writes).toEqual([{ kind: 'close', day: 1, voter: 104 }]);
    expect(applyEvents({ day: 1, phase: 'night', physResetMoves: null }, [close]).writes).toEqual([]);
  });
  it('a kill with its seat is saved with it', () => {
    const kill = { articleId: 5, voter: MOD, votee: 104, type: 'killed', misc: '', valid: 1, edited: 0, seat: 4 };
    expect(applyEvents({ day: 1, phase: 'day', physResetMoves: null }, [kill]).writes).toEqual([
      { kind: 'death', votee: 104, deathPhase: 'night', deathDay: 0, seat: 4 },
    ]);
  });
});
