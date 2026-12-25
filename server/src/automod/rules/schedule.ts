// When automod's phases end (old get_phase_length, get_min_phase_length,
// next_deadline, all_game_actions_locked and check_for_nightfall_ending in
// bin/game_function_sub.pl), and the Dawn and Dusk posts.
//
// Times are clock times in GAME_TZ, as the old ADDTIME() on stored datetimes
// worked them out, and "now" is taken to the minute, as the old $now was.
//
//   Standard games: the phase ends at the next day kill time (entering day)
//   or night deadline (entering night). It must last at least its minimum,
//   else it ends a day later: a night at least the gap from the day kill time
//   to the night deadline; a day at least 18 hours, or 24 hours less that
//   night, whichever is less (the old code dropped the night's minutes).
//   Fast games: the day or night length.
//   Games that don't run over weekends: a phase ending on a Saturday or
//   Sunday ends on the Monday instead (old bug 11: it added 48 hours to both,
//   so a Sunday end moved to Tuesday).
//
// A phase change made late (the jobs round came a minute or more after the
// deadline) is timed from its deadline, not from when it was made: the old
// code timed it from "now", so a dusk posted two minutes late made a night
// two minutes short of its minimum, and the night ran a day longer. Early
// changes (nightfall, every seat locked) and the start are timed from now.
//
// Fixed old bug 13: early dusk counts only the nightfall votes still
// standing (taken-back ones counted too).

import { GAME_TZ } from '../../games/deadlines.ts';
import type { DayTally, TieBreak } from '../../votes/tally.ts';
import type { RuleSeat } from './model.ts';

export interface ScheduleGame {
  speed: 'Standard' | 'Fast';
  /** Seconds after midnight: the day kill time (lynch_time) and the night deadline (na_deadline). */
  dayKillAt: number;
  nightAt: number;
  /** Fast games: the day and night lengths, in seconds. */
  dayLength: number;
  nightLength: number;
  /** The game runs over weekends (Games.automod_weekend). */
  weekends: boolean;
}

const DAY = 24 * 3600;

/** Now, to the minute (the old $now). */
export function toMinute(now: Temporal.ZonedDateTime): Temporal.ZonedDateTime {
  return now.withTimeZone(GAME_TZ).round({ smallestUnit: 'minute', roundingMode: 'floor' });
}

/** Where the next phase is timed from: the deadline that was due, else now. */
export function phaseStart(now: Temporal.ZonedDateTime, due: Temporal.ZonedDateTime | null): Temporal.ZonedDateTime {
  return due !== null && Temporal.ZonedDateTime.compare(due, now) <= 0 ? due : now;
}

/** The shortest the phase may be, in seconds. */
export function minimumLength(game: ScheduleGame, entering: 'day' | 'night'): number {
  if (game.speed === 'Fast') return entering === 'day' ? game.dayLength : game.nightLength;
  const night = (((game.nightAt - game.dayKillAt) % DAY) + DAY) % DAY;
  return entering === 'night' ? night : Math.min(18 * 3600, DAY - night);
}

/** The end of the phase being entered at `from` (see phaseStart). */
export function phaseEnd(game: ScheduleGame, entering: 'day' | 'night', from: Temporal.ZonedDateTime): Temporal.ZonedDateTime {
  const start = toMinute(from).toPlainDateTime();
  const min = minimumLength(game, entering);
  let length: number;
  if (game.speed === 'Fast') {
    length = min;
  } else {
    const at = entering === 'day' ? game.dayKillAt : game.nightAt;
    const clock = start.hour * 3600 + start.minute * 60;
    length = at - clock >= 0 ? at - clock : DAY - (clock - at);
    if (length < min) length += DAY;
  }
  let end = start.add({ seconds: length });
  if (!game.weekends) {
    if (end.dayOfWeek === 6) end = end.add({ days: 2 });
    else if (end.dayOfWeek === 7) end = end.add({ days: 1 });
  }
  return end.toZonedDateTime(GAME_TZ);
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Mon. Jan 5, 2027 at 4:01 PM" (the old '%a. %b %e, %Y at %l:%i %p'). */
export function deadlineText(at: Temporal.ZonedDateTime): string {
  const t = at.withTimeZone(GAME_TZ);
  const hour = t.hour % 12 === 0 ? 12 : t.hour % 12;
  return `${DAYS[t.dayOfWeek - 1]}. ${MONTHS[t.month - 1]} ${t.day}, ${t.year} at ${hour}:${String(t.minute).padStart(2, '0')} ${t.hour < 12 ? 'AM' : 'PM'}`;
}

/** Whether a time is on a Saturday or Sunday (games that don't run over weekends wait). */
export const isWeekend = (at: Temporal.ZonedDateTime): boolean => at.withTimeZone(GAME_TZ).dayOfWeek >= 6;

/** The Dawn post: Day begins. */
export const dawnText = (duskAt: Temporal.ZonedDateTime): string => `[b][Dawn][/b]\nDusk will be at ${deadlineText(duskAt)}.\n`;

/** The Dusk post: Night begins; the day kill follows once the votes are counted. */
export const duskText = (dawnAt: Temporal.ZonedDateTime): string =>
  `[b][Dusk][/b]\nDawn will be at ${deadlineText(dawnAt)}.\n\nr{Please don't post until your moderator has posted the results of the day actions.}r\n`;

/** The post that opens a game without random N0 views. */
export const night0Text = (dawnAt: Temporal.ZonedDateTime): string =>
  `It is Night 0.  If you have N0 orders please do that now.  Dawn will be posted ${deadlineText(dawnAt)}`;

/** Dawn comes early when every living seat has locked its game actions. */
export const earlyDawn = (seats: readonly RuleSeat[]): boolean => seats.filter((s) => s.alive).every((s) => s.locked);

/**
 * Dusk comes early on nightfall votes. With nobody voting other than
 * nightfall and nobody not voting, always; else, by the tie-breaker, when
 * the leading player's nightfall votes beat the runner-up's plus every other
 * vote and every non-voter (lhlv: at least as many, and some; lhv: more).
 * A "nightfall vote" is a standing vote by a player also voting nightfall;
 * the two lines are the tally's first two, as the old code read them, and
 * count only when they are players.
 */
export function earlyDusk(tally: DayTally, tieBreak: TieBreak): boolean {
  const nf = (i: number): number => {
    const line = tally.byVotee[i];
    return line && line.id !== null ? line.votes.filter((v) => !v.unvoted && v.nightfall).length : 0;
  };
  const leader = nf(0);
  const second = nf(1);
  const others = tally.byVotee.reduce((n, line) => n + line.votes.filter((v) => !v.unvoted && !v.nightfall).length, 0);
  const notVoting = tally.notVoting.length;
  if (others + notVoting === 0) return true;
  return tieBreak === 'lhlv' ? leader >= second + others + notVoting && leader > 0 : leader > second + others + notVoting;
}
