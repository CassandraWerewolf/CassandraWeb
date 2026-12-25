// An automod game in sign-up (old check_players, check_game and
// time_to_start in bin/automod.pl and bin/game_function_sub.pl):
//
//   - a player asked to confirm 24 hours ago who hasn't is taken off the list
//     (the engine then edits the thread's player list);
//   - a player who joined, or last confirmed, a week ago is asked by
//     GeekMail to confirm within 24 hours;
//   - a game no one has signed up for in a week is canceled (old bug 19: the
//     old code deleted the game, thread and all; now it is Canceled, with a
//     notice in its thread);
//   - a full game starts once its start time has passed: a Standard game on
//     its start date, a Fast game at its start minute.
//
// Seats.signup_checked_at is when the seat last joined or confirmed (set by
// signup_join and signup_confirm), or when Cassandra asked it to confirm.

import { SITE } from '../../jobs/bggTexts.ts';
import { GAME_TZ } from '../../games/deadlines.ts';
import { toMinute } from './schedule.ts';

/** A seat in sign-up, as the checks read it. */
export interface SignupSeat {
  /** Seats.id. */
  id: number;
  /** Joined, confirmed, or was asked (signup_checked_at). */
  checkedAt: Temporal.Instant;
  /** Asked to confirm, and hasn't (need_to_confirm). */
  asked: boolean;
}

/** A game in sign-up, as the checks read it. */
export interface SignupGame {
  /** The players it needs to start. */
  maxPlayers: number;
  speed: 'Standard' | 'Fast';
  /** null: no start time set (it may start when full). */
  startAt: Temporal.ZonedDateTime | null;
  /** When the game was made (automod_timestamp). */
  createdAt: Temporal.Instant;
}

/** What the sign-up checks decided. */
export interface SignupOutcome {
  /** Off the list: asked 24 hours ago and didn't confirm. */
  remove: number[];
  /** To ask by GeekMail (then marked asked, checked now). */
  ask: number[];
  /** Cancel the game: no one has signed up in a week. */
  cancel: boolean;
  /** Start the game: full, everyone confirmed, and its start time has come. */
  start: boolean;
}

const HOUR = 3600 * 1000;

/**
 * The sign-up checks (see the top of this file).
 *
 * @param game - the game in sign-up
 * @param seats - its seats
 * @param now - the time of this round
 * @returns whom to remove and ask, and whether to cancel or start
 */
export function signupStep(game: SignupGame, seats: readonly SignupSeat[], now: Temporal.Instant): SignupOutcome {
  const ago = (t: Temporal.Instant): number => now.epochMilliseconds - t.epochMilliseconds;
  const remove = seats.filter((s) => s.asked && ago(s.checkedAt) >= 24 * HOUR).map((s) => s.id);
  const staying = seats.filter((s) => !remove.includes(s.id));
  const ask = staying.filter((s) => !s.asked && ago(s.checkedAt) >= 7 * 24 * HOUR).map((s) => s.id);
  if (staying.length === 0) {
    return { remove, ask, cancel: ago(game.createdAt) >= 7 * 24 * HOUR, start: false };
  }
  const confirmed = staying.filter((s) => !s.asked && !ask.includes(s.id)).length;
  return { remove, ask, cancel: false, start: confirmed === game.maxPlayers && timeToStart(game, now) };
}

/**
 * Whether a full game may start: a Standard game on its start date (from
 * midnight); a Fast game at its start minute; with no start time, at once.
 *
 * @param game - the game in sign-up
 * @param now - the time of this round
 * @returns true when its start time has come
 */
export function timeToStart(game: SignupGame, now: Temporal.Instant): boolean {
  if (!game.startAt) return true;
  const current = toMinute(now.toZonedDateTimeISO(GAME_TZ));
  const start = game.startAt.withTimeZone(GAME_TZ);
  const from = game.speed === 'Fast' ? toMinute(start) : start.startOfDay();
  return Temporal.ZonedDateTime.compare(current, from) >= 0;
}

/**
 * The GeekMail asking a player to confirm (old check_players).
 *
 * @param title - the game's title
 * @param threadId - the game's BGG thread (the game page's address)
 * @returns the GeekMail's subject and body
 */
export function confirmMail(title: string, threadId: number): { subject: string; body: string } {
  return {
    subject: `Please confirm your interest in playing ${title}`,
    body:
      `You have 24hrs to confirm that you are still interested in playing in '${title}'.  ` +
      'If you do not confirm in that time your name will be removed from the player list. \n\n' +
      ` Go to ${SITE}/game/${threadId} to confirm.\n`,
  };
}

/** The thread notice when a game is canceled for want of players. */
export const NO_PLAYERS_TEXT = 'This game has been canceled: no one signed up for it in a week.\n';
