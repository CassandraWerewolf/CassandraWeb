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

export interface SignupSeat {
  id: number;
  /** Joined, confirmed, or was asked (signup_checked_at). */
  checkedAt: Temporal.Instant;
  /** Asked to confirm, and hasn't (need_to_confirm). */
  asked: boolean;
}

export interface SignupGame {
  maxPlayers: number;
  speed: 'Standard' | 'Fast';
  /** null: no start time set (it may start when full). */
  startAt: Temporal.ZonedDateTime | null;
  /** When the game was made (automod_timestamp). */
  createdAt: Temporal.Instant;
}

export interface SignupOutcome {
  /** Off the list: asked 24 hours ago and didn't confirm. */
  remove: number[];
  /** To ask by GeekMail (then marked asked, checked now). */
  ask: number[];
  cancel: boolean;
  start: boolean;
}

const HOUR = 3600 * 1000;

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

/** A Standard game starts on its start date (from midnight); a Fast game at its start minute. */
export function timeToStart(game: SignupGame, now: Temporal.Instant): boolean {
  if (!game.startAt) return true;
  const current = toMinute(now.toZonedDateTimeISO(GAME_TZ));
  const start = game.startAt.withTimeZone(GAME_TZ);
  const from = game.speed === 'Fast' ? toMinute(start) : start.startOfDay();
  return Temporal.ZonedDateTime.compare(current, from) >= 0;
}

/** The GeekMail asking a player to confirm (old check_players). */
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
