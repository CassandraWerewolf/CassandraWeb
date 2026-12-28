// Physics schedules (src/physics/schedule.ts): the time slots of each
// frequency on the game clock, and when a schedule is due.
import { describe, expect, it } from 'vitest';
import { dueSlot, gameClock, latestSlot, nextSlot, slotInstant, slotText, type PhysicsScheduleRow } from '../../src/physics/schedule.ts';

const at = (text: string) => Temporal.PlainDateTime.from(text);
const latest = (s: PhysicsScheduleRow, now: string) => {
  const t = latestSlot(s, at(now));
  return t ? slotText(t) : null;
};
const next = (s: PhysicsScheduleRow, now: string) => {
  const t = nextSlot(s, at(now));
  return t ? slotText(t) : null;
};

describe('physics schedule slots', () => {
  it('15mins and 30mins: every quarter or half hour from the minute set', () => {
    expect(latest({ frequency: '15mins', minute: 5, hour: null }, '2026-12-25T10:19:30')).toBe('2026-12-25 10:05:00');
    expect(latest({ frequency: '15mins', minute: 50, hour: null }, '2026-12-25T10:19:00')).toBe('2026-12-25 10:05:00');
    expect(latest({ frequency: '15mins', minute: 5, hour: null }, '2026-12-25T10:20:00')).toBe('2026-12-25 10:20:00');
    expect(latest({ frequency: '30mins', minute: 40, hour: null }, '2026-12-25T10:09:00')).toBe('2026-12-25 09:40:00');
    expect(next({ frequency: '30mins', minute: 40, hour: null }, '2026-12-25T10:10:00')).toBe('2026-12-25 10:40:00');
  });

  it('hourly at the minute; 2hourly on even hours', () => {
    expect(latest({ frequency: 'hourly', minute: 30, hour: null }, '2026-12-25T10:29:59')).toBe('2026-12-25 09:30:00');
    expect(latest({ frequency: '2hourly', minute: 30, hour: null }, '2026-12-25T11:45:00')).toBe('2026-12-25 10:30:00');
    expect(latest({ frequency: '2hourly', minute: 0, hour: null }, '2026-12-25T00:30:00')).toBe('2026-12-25 00:00:00');
    expect(next({ frequency: '2hourly', minute: 30, hour: null }, '2026-12-25T10:30:00')).toBe('2026-12-25 12:30:00');
  });

  it('7daily every day; 5daily Monday to Friday only (the old job ran on Sundays too)', () => {
    expect(latest({ frequency: '7daily', minute: 0, hour: 18 }, '2026-12-27T17:00:00')).toBe('2026-12-26 18:00:00');
    // 2026-12-28 is a Monday: before 18:00 the latest weekday slot is Friday's.
    expect(latest({ frequency: '5daily', minute: 0, hour: 18 }, '2026-12-28T17:59:00')).toBe('2026-12-25 18:00:00');
    expect(latest({ frequency: '5daily', minute: 0, hour: 18 }, '2026-12-28T18:00:00')).toBe('2026-12-28 18:00:00');
    expect(next({ frequency: '5daily', minute: 0, hour: 18 }, '2026-12-25T18:00:00')).toBe('2026-12-28 18:00:00');
  });

  it('immediate has no slots', () => {
    expect(latest({ frequency: 'immediate', minute: 0, hour: null }, '2026-12-25T10:00:00')).toBeNull();
    expect(next({ frequency: 'immediate', minute: 0, hour: null }, '2026-12-25T10:00:00')).toBeNull();
  });

  it('is due when its latest slot is after the last run, once however many slots it missed', () => {
    const s: PhysicsScheduleRow = { frequency: 'hourly', minute: 0, hour: null };
    const now = at('2026-12-25T10:30:00');
    expect(dueSlot(s, null, now)).toBe('2026-12-25 10:00:00');
    expect(dueSlot(s, '2026-12-24 02:00:00', now)).toBe('2026-12-25 10:00:00');
    expect(dueSlot(s, '2026-12-25 09:59:59', now)).toBe('2026-12-25 10:00:00');
    expect(dueSlot(s, '2026-12-25 10:00:00', now)).toBeNull();
    // A schedule set at 10:12 (last_run = then) first runs at 11:00.
    expect(dueSlot(s, '2026-12-25 10:12:41', now)).toBeNull();
    expect(dueSlot(s, '2026-12-25 10:12:41', at('2026-12-25T11:00:00'))).toBe('2026-12-25 11:00:00');
  });

  it('works on the game clock (America/Chicago) and sends UTC', () => {
    expect(slotText(gameClock(Temporal.Instant.from('2026-12-25T16:07:42Z')))).toBe('2026-12-25 10:07:00');
    expect(slotInstant(at('2026-12-25T10:00:00'))).toBe('2026-12-25T16:00:00Z');
    expect(slotInstant(at('2026-07-01T10:00:00'))).toBe('2026-07-01T15:00:00Z');
  });
});
