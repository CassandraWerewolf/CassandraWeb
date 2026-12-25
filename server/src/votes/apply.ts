// What the scanner's events change: a port of bin/insert_votes_db.pl's rules.
// It returns the list of writes, in order; the jobs runner sends them to the
// database in one transaction (procedure votes_scan_apply, step 2).
//
// The rules, as the Perl had them, with the game's phase and day carried from
// one event to the next:
//   - dawn, at night: the next day begins (day + 1); the tally flag is cleared
//     and the day log gets the dawn. A dawn during the day changes nothing.
//   - dusk: night begins (same day number); the tally flag is set and the day
//     log gets the dusk.
//   - tally, during the day: the tally flag is set (a tally post is due).
//   - killed: the player dies. Killed during the day, the death is dated the
//     night before (day - 1); at night, it is that day's day kill, and night
//     orders still aimed at nobody are aimed at the killed player. (The
//     database step also handles the physics side: the seat's items and a
//     corpse at its location.)
//   - vote and unvote are saved only during the day, with the day's number.
//   - close (new games only: a holder who took a seat while holding another;
//     src/votes/scanner.ts, `seatTurns`): during the day, their own open vote
//     of the day is closed, as seat_handover does; at night nothing happens.
//   - a killed event that names its seat (`seatTurns`) kills that seat.
//   - an event whose type equals the game's physics "reset moves" phase resets
//     everyone's moves (before anything else for that event).
//
// The hand-off: the Perl scanner printed comma-separated lines and the saver
// split them on commas, so an unknown vote whose text held a comma lost its
// end and shifted the valid and edited fields. `handOff` copies that when
// `fixComma` is off (the parity harness); with it on (Todd, 2026-12-24) the
// event passes unchanged.

import { perlLine, type ScanEvent } from './scanner.ts';

/** The game's state before the events: its day, phase and physics reset action. */
export interface ApplyGame {
  day: number;
  /** 'day' or 'night'. */
  phase: string;
  /** Games.phys_reset_moves: the action that resets physics moves, if any. */
  physResetMoves: string | null;
}

/** An event after the hand-off. With the comma bug, valid and edited may be any text (or missing). */
export interface HandedEvent {
  articleId: number;
  voter: number;
  votee: number | null;
  type: string;
  misc: string;
  valid: number | string | null;
  edited: number | string | null;
  /** A [killed]'s seat (`seatTurns`). */
  seat?: number;
}

/** One change to save, in order (votes_scan_apply carries them out in one transaction). */
export type Write =
  | { kind: 'reset_moves' }
  | { kind: 'game_set'; phase: string; day: number; updatedTally: 0 | 1 }
  | { kind: 'day_log'; phase: string; day: number; articleId: number }
  | { kind: 'night_targets'; votee: number | null }
  | { kind: 'death'; votee: number | null; deathPhase: string; deathDay: number; seat?: number }
  | { kind: 'close'; day: number; voter: number }
  | {
      kind: 'vote';
      articleId: number;
      day: number;
      voter: number;
      votee: number | null;
      type: string;
      misc: string;
      valid: number | string | null;
      edited: number | string | null;
    };

/** Perl's split(/,/): trailing empty fields are dropped. */
function perlSplit(line: string): string[] {
  const parts = line.split(',');
  while (parts.length > 0 && parts.at(-1) === '') parts.pop();
  return parts;
}

/** A split field as an id, or null when empty. */
const toId = (s: string | undefined): number | null => (s === undefined || s === '' ? null : Number(s));

/**
 * The events as the saver gets them: unchanged with `fixComma`, else through the Perl's comma-separated lines (an unknown vote's comma shifts its fields, as before).
 */
export function handOff(events: readonly ScanEvent[], fixComma: boolean): HandedEvent[] {
  if (fixComma) return events.map((e) => ({ ...e }));
  return events.map((e) => {
    const [article, voter, votee, type, misc, valid, edited] = perlSplit(perlLine(e));
    return {
      articleId: Number(article),
      voter: Number(voter),
      votee: toId(votee),
      type: type ?? '',
      misc: misc ?? '',
      valid: valid ?? null,
      edited: edited ?? null,
    };
  });
}

/** The writes the events call for, and the game's phase and day after them. */
export interface ApplyResult {
  writes: Write[];
  /** The game's phase and day after the events. */
  phase: string;
  day: number;
}

/**
 * Works out what the scanner's events change, carrying the game's phase and day from one event to the next.
 * @param game - The game's state before the events.
 * @param events - The events, as {@link handOff} gives them.
 * @returns The writes in order, and the phase and day after them.
 */
export function applyEvents(game: ApplyGame, events: readonly HandedEvent[]): ApplyResult {
  let { day, phase } = game;
  const writes: Write[] = [];
  for (const e of events) {
    if (game.physResetMoves !== null && e.type === game.physResetMoves) writes.push({ kind: 'reset_moves' });

    if (e.type === 'dawn' && phase === 'night') {
      day++;
      phase = 'day';
      writes.push({ kind: 'game_set', phase, day, updatedTally: 0 });
      writes.push({ kind: 'day_log', phase, day, articleId: e.articleId });
    } else if (e.type === 'dusk') {
      phase = 'night';
      writes.push({ kind: 'game_set', phase, day, updatedTally: 1 });
      writes.push({ kind: 'day_log', phase, day, articleId: e.articleId });
    } else if (e.type === 'tally' && phase === 'day') {
      writes.push({ kind: 'game_set', phase, day, updatedTally: 1 });
    } else if (e.type === 'killed') {
      let deathPhase: string;
      let deathDay: number;
      if (phase === 'day') {
        deathPhase = 'night';
        deathDay = day - 1;
      } else {
        deathPhase = 'day';
        deathDay = day;
        writes.push({ kind: 'night_targets', votee: e.votee });
      }
      writes.push({ kind: 'death', votee: e.votee, deathPhase, deathDay, ...(e.seat === undefined ? {} : { seat: e.seat }) });
    } else if (e.type === 'close') {
      if (phase === 'day') writes.push({ kind: 'close', day, voter: e.voter });
    } else if (phase === 'day' && (e.type === 'vote' || e.type === 'unvote')) {
      writes.push({
        kind: 'vote',
        articleId: e.articleId,
        day,
        voter: e.voter,
        votee: e.votee,
        type: e.type,
        misc: e.misc,
        valid: e.valid,
        edited: e.edited,
      });
    }
  }
  return { writes, phase, day };
}
