// The vote scanner's fixes and new rules (Todd, 2026-12-24), which the golden
// files can't show because the Perl never had them. The invented cases are
// shared with the golden files (votes-golden/scan.cases.json).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyEvents, handOff } from '../../src/votes/apply.ts';
import { NEW_SCAN, PERL_SCAN, perlLine, scanPosts, type ScanOptions } from '../../src/votes/scanner.ts';
import { scanInput, type ScanCase } from './votes-cases.ts';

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
    expect(NEW_SCAN).toEqual({ unicode: true, holderTimes: true, skipEmptyPosts: true });
    expect(PERL_SCAN).toEqual({ unicode: false, holderTimes: false, skipEmptyPosts: false });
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
