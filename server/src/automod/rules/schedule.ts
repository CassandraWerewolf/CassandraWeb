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

/** A game's schedule settings, as the deadline rules read them. */
export interface ScheduleGame {
  /** Standard: deadlines at set times of day; Fast: phases of set lengths. */
  speed: 'Standard' | 'Fast';
  /** The day kill time (Games.lynch_time), in seconds after midnight Central. */
  dayKillAt: number;
  /** The night deadline (Games.na_deadline), in seconds after midnight Central. */
  nightAt: number;
  /** A Fast game's day length, in seconds. */
  dayLength: number;
  /** A Fast game's night length, in seconds. */
  nightLength: number;
  /** The game runs over weekends (Games.automod_weekend). */
  weekends: boolean;
}

const DAY = 24 * 3600;

/**
 * Now, to the minute (the old $now).
 *
 * @param now - the time
 * @returns the time in Central, seconds dropped
 */
export function toMinute(now: Temporal.ZonedDateTime): Temporal.ZonedDateTime {
  return now.withTimeZone(GAME_TZ).round({ smallestUnit: 'minute', roundingMode: 'floor' });
}

/**
 * Whether a phase's deadline has passed. A Standard game's deadline minute
 * counts, as moderators have always run dusk ("dusk at 4:00 PM": a vote
 * posted at 4:00 by BGG's clock counts; the dusk post comes at 4:01), so
 * the deadline is past only once its minute is over. The old site stored
 * automod's times a minute late for this; they're now stored as chosen, so
 * pages and posts say 4:00. A Fast game's deadline is exact.
 *
 * @param speed - the game's speed
 * @param deadline - the phase's deadline, as stored
 * @param now - the time of this round
 * @returns true once the deadline (and, for Standard games, its minute) is past
 */
export function deadlinePassed(speed: ScheduleGame['speed'], deadline: Temporal.ZonedDateTime, now: Temporal.Instant): boolean {
  const end = speed === 'Standard' ? deadline.add({ minutes: 1 }) : deadline;
  return Temporal.Instant.compare(now, end.toInstant()) >= 0;
}

/**
 * Where the next phase is timed from: the deadline that was due, else now
 * (so a late phase change doesn't push the next deadline: old bug 22).
 *
 * @param now - the time of this round
 * @param due - the deadline that ended the phase, or null
 * @returns the deadline when it has passed, else now
 */
export function phaseStart(now: Temporal.ZonedDateTime, due: Temporal.ZonedDateTime | null): Temporal.ZonedDateTime {
  return due !== null && Temporal.ZonedDateTime.compare(due, now) <= 0 ? due : now;
}

/**
 * The shortest the phase may be.
 *
 * @param game - the schedule settings
 * @param entering - the phase being entered
 * @returns its shortest length, in seconds
 */
export function minimumLength(game: ScheduleGame, entering: 'day' | 'night'): number {
  if (game.speed === 'Fast') return entering === 'day' ? game.dayLength : game.nightLength;
  const night = (((game.nightAt - game.dayKillAt) % DAY) + DAY) % DAY;
  return entering === 'night' ? night : Math.min(18 * 3600, DAY - night);
}

/**
 * The end of the phase being entered at `from` (see phaseStart): the next
 * deadline time at least the minimum length away, moved off weekends for
 * games that don't run then.
 *
 * @param game - the schedule settings
 * @param entering - the phase being entered
 * @param from - when the phase starts
 * @returns its deadline, Central
 */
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

/**
 * A deadline as the posts say it (the old '%a. %b %e, %Y at %l:%i %p').
 *
 * @param at - the deadline
 * @returns "Mon. Jan 5, 2027 at 4:01 PM", Central time
 */
export function deadlineText(at: Temporal.ZonedDateTime): string {
  const t = at.withTimeZone(GAME_TZ);
  const hour = t.hour % 12 === 0 ? 12 : t.hour % 12;
  return `${DAYS[t.dayOfWeek - 1]}. ${MONTHS[t.month - 1]} ${t.day}, ${t.year} at ${hour}:${String(t.minute).padStart(2, '0')} ${t.hour < 12 ? 'AM' : 'PM'}`;
}

/**
 * Whether a time is on a Saturday or Sunday (games that don't run over weekends wait).
 *
 * @param at - the time
 * @returns true on a Saturday or Sunday, Central time
 */
export const isWeekend = (at: Temporal.ZonedDateTime): boolean => at.withTimeZone(GAME_TZ).dayOfWeek >= 6;

/**
 * The Dawn post: Day begins.
 *
 * @param duskAt - the next dusk deadline
 * @returns the post's BBCode
 */
export const dawnText = (duskAt: Temporal.ZonedDateTime): string => `[b][Dawn][/b]\nDusk will be at ${deadlineText(duskAt)}.\n`;

/**
 * The Dusk post: Night begins; the day kill follows once the votes are counted.
 *
 * @param dawnAt - the next dawn deadline
 * @returns the post's BBCode
 */
export const duskText = (dawnAt: Temporal.ZonedDateTime): string =>
  `[b][Dusk][/b]\nDawn will be at ${deadlineText(dawnAt)}.\n\nr{Please don't post until your moderator has posted the results of the day actions.}r\n`;

/**
 * The post that opens a game without random N0 views.
 *
 * @param dawnAt - the Night 0 deadline
 * @returns the post's text
 */
export const night0Text = (dawnAt: Temporal.ZonedDateTime): string =>
  `It is Night 0.  If you have N0 orders please do that now.  Dawn will be posted ${deadlineText(dawnAt)}`;

/**
 * Dawn comes early when every living seat has locked its game actions.
 *
 * @param seats - the game's seats
 * @returns true when every living seat is locked
 */
export const earlyDawn = (seats: readonly RuleSeat[]): boolean => seats.filter((s) => s.alive).every((s) => s.locked);

/**
 * Dusk comes early on nightfall votes. With nobody voting other than
 * nightfall and nobody not voting, always; else, by the tie-breaker, when
 * the leading player's nightfall votes beat the runner-up's plus every other
 * vote and every non-voter (lhlv: at least as many, and some; lhv: more).
 * A "nightfall vote" is a standing vote by a player also voting nightfall;
 * the two lines are the tally's first two, as the old code read them, and
 * count only when they are players.
 *
 * @param tally - the day's tally
 * @param tieBreak - the game's tie break (lhv or lhlv)
 * @returns true when dusk may come early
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
