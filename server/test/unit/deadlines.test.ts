// Deadlines (src/games/deadlines.ts): every case of bin/test_game_deadlines.php,
// with the same expected results, plus daylight-saving edges and the sub-thread
// fallback.
import { describe, expect, it } from 'vitest';
import { apiTime, gameDeadline, GAME_TZ, nextDeadline, storedDateTime, timeSeconds, type DeadlineTimes, type DuskDays } from '../../src/games/deadlines.ts';

const BLANK: DeadlineTimes = {
  phase: 'day', deadline_speed: 'Standard', lynch_time: null, na_deadline: null,
  day_length: null, night_length: null, automod_nextdeadline: null, automod_phase_change: null,
};

/** "2026-12-16 12:00" in BGG time. */
function at(local: string): Temporal.Instant {
  return Temporal.PlainDateTime.from(local.replace(' ', 'T')).toZonedDateTime(GAME_TZ).toInstant();
}

function deadline(game: Partial<DeadlineTimes>, days: DuskDays | null, now: string): string | null {
  return apiTime(nextDeadline({ ...BLANK, ...game }, days, at(now)));
}

const STD = { lynch_time: '18:00:00', na_deadline: '08:00:00' };
const NIGHT = { phase: 'night' };
const MWF: DuskDays = { mon: 1, tue: 0, wed: 1, thu: 0, fri: 1, sat: 0, sun: 0 };
const NONE: DuskDays = { mon: 0, tue: 0, wed: 0, thu: 0, fri: 0, sat: 0, sun: 0 };
const FAST = { deadline_speed: 'Fast', day_length: '36:00:00', night_length: '12:00:00', automod_phase_change: '2026-12-16 10:00:00' };

type Case = [label: string, game: Partial<DeadlineTimes>, days: DuskDays | null, now: string, want: string | null];

describe('Standard games (6 PM BGG dusk, 8 AM dawn; December is CST, UTC-6)', () => {
  it.each<Case>([
    ['day, before dusk: today 6 PM', STD, null, '2026-12-16 12:00', '2026-12-17T00:00:00Z'],
    ['day, dusk 1 hour ago, not posted: still today (Dusk due)', STD, null, '2026-12-16 19:00', '2026-12-17T00:00:00Z'],
    ['day, dusk exactly 6 hours ago: still today', STD, null, '2026-12-17 00:00', '2026-12-17T00:00:00Z'],
    ['day, dusk over 6 hours ago: tomorrow', STD, null, '2026-12-17 00:01', '2026-12-18T00:00:00Z'],
    ['night, evening: dawn tomorrow 8 AM', { ...NIGHT, ...STD }, null, '2026-12-16 22:00', '2026-12-17T14:00:00Z'],
    ['night, dawn 2 hours ago, not posted: Dawn due', { ...NIGHT, ...STD }, null, '2026-12-17 10:00', '2026-12-17T14:00:00Z'],
    ['dusk at 1:30 AM, evening before: tonight after midnight', { lynch_time: '01:30:00' }, null, '2026-12-16 22:00', '2026-12-17T07:30:00Z'],
    ['no dusk time set: none', { na_deadline: '08:00:00' }, null, '2026-12-16 12:00', null],
    ['no dawn time set, at night: none', { ...NIGHT, lynch_time: '18:00:00' }, null, '2026-12-16 22:00', null],
  ])('%s', (_label, game, days, now, want) => {
    expect(deadline(game, days, now)).toBe(want);
  });
});

describe('game days (Auto_dusk Mon, Wed, Fri)', () => {
  it.each<Case>([
    ['Wed noon: Wed 6 PM', STD, MWF, '2026-12-16 12:00', '2026-12-17T00:00:00Z'],
    ['Thu noon: Fri 6 PM', STD, MWF, '2026-12-17 12:00', '2026-12-19T00:00:00Z'],
    ['Fri 7 PM, not posted: Fri (Dusk due)', STD, MWF, '2026-12-18 19:00', '2026-12-19T00:00:00Z'],
    ['Sat 10 AM: Mon 6 PM', STD, MWF, '2026-12-19 10:00', '2026-12-22T00:00:00Z'],
    ['game days do not apply to dawn', { ...NIGHT, ...STD }, MWF, '2026-12-19 22:00', '2026-12-20T14:00:00Z'],
    ['row with no days ticked: every day', STD, NONE, '2026-12-19 10:00', '2026-12-20T00:00:00Z'],
  ])('%s', (_label, game, days, now, want) => {
    expect(deadline(game, days, now)).toBe(want);
  });
});

describe('daylight saving (US: 2027-03-14 and 2026-11-01)', () => {
  it.each<Case>([
    ['Sat 13 Mar, CST: 6 PM is 00:00Z', STD, null, '2027-03-13 12:00', '2027-03-14T00:00:00Z'],
    ['Sun 14 Mar, CDT: 6 PM is 23:00Z', STD, null, '2027-03-14 12:00', '2027-03-14T23:00:00Z'],
    ['Sat 31 Oct, CDT, evening: dawn Sun 8 AM CST', { ...NIGHT, ...STD }, null, '2026-10-31 22:00', '2026-11-01T14:00:00Z'],
    // Added in the rebuild:
    ['a 2:30 AM dawn on the spring-forward Sunday moves to 3:30 AM CDT', { ...NIGHT, na_deadline: '02:30:00' }, null, '2027-03-13 22:00', '2027-03-14T08:30:00Z'],
    ['a 1:30 AM dawn on the fall-back Sunday is the first 1:30 (CDT)', { ...NIGHT, na_deadline: '01:30:00' }, null, '2026-10-31 22:00', '2026-11-01T06:30:00Z'],
    ['the 6-hour grace is clock time: at 7 AM on the spring-forward Sunday a midnight dusk is past', { lynch_time: '00:00:00' }, null, '2027-03-14 07:00', '2027-03-15T05:00:00Z'],
    ['and at 6 AM (5 elapsed hours) it is still due', { lynch_time: '00:00:00' }, null, '2027-03-14 06:00', '2027-03-14T06:00:00Z'],
    ['at 7 AM on the fall-back Sunday the grace reaches back to the second 1 AM: a 1 AM dawn is past', { ...NIGHT, na_deadline: '01:00:00' }, null, '2026-11-01 07:00', '2026-11-02T07:00:00Z'],
    ['Fast, 12 hours from 8 PM across the fall-back night ends at 8 AM (clock time, as automod)', { ...FAST, ...NIGHT, automod_phase_change: '2026-10-31 20:00:00' }, null, '2026-10-31 22:00', '2026-11-01T14:00:00Z'],
  ])('%s', (_label, game, days, now, want) => {
    expect(deadline(game, days, now)).toBe(want);
  });
});

describe('automod and Fast games', () => {
  it.each<Case>([
    ['automod next deadline in the future: that', { automod_nextdeadline: '2026-12-17 09:15:00', ...STD }, null, '2026-12-16 12:00', '2026-12-17T15:15:00Z'],
    ['automod deadline 1 hour ago: that (due)', { automod_nextdeadline: '2026-12-16 11:00:00', ...STD }, null, '2026-12-16 12:00', '2026-12-16T17:00:00Z'],
    ['automod deadline a day old: ignored, Standard rule', { automod_nextdeadline: '2026-12-15 09:00:00', ...STD }, null, '2026-12-16 12:00', '2026-12-17T00:00:00Z'],
    ['Fast, day of 36 hours', FAST, null, '2026-12-16 12:00', '2026-12-18T04:00:00Z'],
    ['Fast, night of 12 hours', { ...NIGHT, ...FAST }, null, '2026-12-16 12:00', '2026-12-17T04:00:00Z'],
    ['Fast, ended over 6 hours ago: none', { ...NIGHT, ...FAST }, null, '2026-12-17 05:00', null],
    ['Fast, no phase change recorded (old zero date): none', { ...FAST, automod_phase_change: '0000-00-00 00:00:00' }, null, '2026-12-16 12:00', null],
    // Added in the rebuild:
    ['Fast, no phase change recorded (NULL): none', { ...FAST, automod_phase_change: null }, null, '2026-12-16 12:00', null],
    ['Fast, a zero length: none', { ...FAST, day_length: '00:00:00' }, null, '2026-12-16 12:00', null],
    ['a dusk time past 24 hours runs into the next day', { lynch_time: '30:00:00' }, null, '2026-12-16 13:00', '2026-12-17T12:00:00Z'],
  ])('%s', (_label, game, days, now, want) => {
    expect(deadline(game, days, now)).toBe(want);
  });
});

describe('a sub-thread with no times uses its parent\'s, in its own phase', () => {
  const now = at('2026-12-16 22:00');
  it('its own times win', () => {
    const own = { ...BLANK, ...STD, phase: 'night' };
    expect(apiTime(gameDeadline(own, null, { times: { ...BLANK, lynch_time: '20:00:00' }, days: null }, now))).toBe('2026-12-17T14:00:00Z');
  });
  it("with none, the parent's times in the sub-thread's phase", () => {
    const parent = { times: { ...BLANK, ...STD, phase: 'day' }, days: null };
    expect(apiTime(gameDeadline({ ...BLANK, phase: 'night' }, null, parent, now))).toBe('2026-12-17T14:00:00Z');
  });
  it("and the parent's game days", () => {
    const parent = { times: { ...BLANK, ...STD }, days: MWF };
    expect(apiTime(gameDeadline({ ...BLANK }, null, parent, at('2026-12-17 12:00')))).toBe('2026-12-19T00:00:00Z');
  });
  it('none without a parent', () => {
    expect(gameDeadline({ ...BLANK }, null, null, now)).toBeNull();
  });
});

describe('reading stored values', () => {
  it.each([
    ['2026-12-16 18:00:00', '2026-12-17T00:00:00Z'],
    ['2026-12-17T00:00:00Z', '2026-12-17T00:00:00Z'],
    ['2026-07-01T05:00:00.000Z', '2026-07-01T05:00:00Z'],
    ['2026-13-01T00:00:00Z', null],
    ['0000-00-00 00:00:00', null],
    ['2026-02-30 10:00:00', null],
    ['', null],
    [null, null],
  ])('storedDateTime(%j)', (value, want) => {
    expect(apiTime(storedDateTime(value))).toBe(want);
  });
  it.each([
    ['18:00:00', 64800],
    ['36:00:00', 129600],
    ['18:30', 66600],
    ['-01:00:00', null],
    [null, null],
  ])('timeSeconds(%j)', (value, want) => {
    expect(timeSeconds(value)).toBe(want);
  });
  it('apiTime drops fractions of a second', () => {
    expect(apiTime(Temporal.Instant.from('2026-12-16T18:00:00.987Z'))).toBe('2026-12-16T18:00:00Z');
  });
});
