// The vote scanner: a port of bin/scan_posts_for_votes.pl. Given a game's
// posts and its people, it lists the actions they contain, one event per
// action, in the order the Perl printed its lines. It reads and writes nothing;
// the jobs runner gives it its input and saves the result (src/votes/apply.ts).
//
// What it does, as the Perl did:
//   - Who counts: moderators, Cassandra (user 306) and the living seat holders.
//     A post by anyone else is skipped, except a former holder's post written
//     while they held the seat (it counts for whoever holds the seat now; see
//     `holderTimes`).
//   - Each post loses its quotes (src/votes/postText.ts). A moderator's post
//     is searched for [dusk], [dawn], [killed NAME] and [tally] (a post with
//     "The Cassandra Automatic Vote Tally System", an old tally, is skipped); a
//     player's for [unvote …], [vote NAME] and [tally]. All actions of one kind
//     come before the next kind, whatever their order in the post.
//   - A name is first looked up exactly (lower-cased user name, the alias in a
//     game that votes by alias, a former holder's name), then fuzzily
//     (src/votes/trigram.ts) among the living players' names, aliases and
//     nicknames, plus "nightfall", "all" and "no kill". A nickname found
//     stands for its player. No single best match: "unknown:<text>", invalid.
//   - An edited post's votes are invalid (dusk, dawn and tally still count).
//   - Nightfall and No Kill votes are valid only when the game allows them;
//     "vote all" and "unvote nightfall" are invalid; "unvote all" is valid.
//   - Once [killed], a player can't vote for the rest of the scan.
//
// Options, each a fix or decision the parity harness can turn off to match
// the Perl (Todd, 2026-12-24); NEW_SCAN has them all on, PERL_SCAN all off:
//   - `unicode`: read text as Unicode, so names with accents match. The Perl
//     read bytes (src/votes/postText.ts).
//   - `holderTimes`: a former holder's post counts for the seat when it was
//     written before the seat changed hands. Old data had no hand-over times,
//     so the Perl never did this.
//   - `skipEmptyPosts`: an empty post (or one of only spaces or comments) is
//     skipped. The Perl died on it; the collector stopped (set -e), so that
//     scan's votes were never saved, and the next scan started after it.
// Dropped (Todd, 2026-12-24): the Perl's hard-coded rule for game 3147 (anyone
// could be voted for).

import { findActions } from './actions.ts';
import { postScanText, unescapeScanText, utf8Bytes } from './postText.ts';
import { Trigram } from './trigram.ts';

export const CASSANDRA_USER_ID = 306;

export type ActionType = 'vote' | 'unvote' | 'dawn' | 'dusk' | 'killed' | 'tally';

export interface ScanGame {
  voteByAlias: boolean;
  allowNightfall: boolean;
  allowNoKill: boolean;
}

export interface ScanPerson {
  userId: number;
  /** The user name as stored. */
  name: string;
}

export interface ScanPlayer extends ScanPerson {
  /** The seat's alias, if any. */
  alias: string | null;
}

export interface ScanHolder extends ScanPerson {
  /** When they took the seat, in ms since 1970; null when not known (and for the first holder). */
  startedAt: number | null;
}

export interface ScanSeat {
  /** Who has held the seat, first to current. Only seats that changed hands matter. */
  holders: ScanHolder[];
}

export interface ScanPost {
  articleId: number;
  userId: number;
  /** When it was posted, in ms since 1970. */
  time: number;
  text: string;
  numEdits: number;
}

export interface Nickname {
  abbrev: string;
  /** The player's user name. */
  name: string;
}

export interface ScanInput {
  game: ScanGame;
  /** Holders of living seats. */
  living: ScanPlayer[];
  /** The game's moderators (Cassandra is added by the scanner). */
  moderators: ScanPerson[];
  seats: ScanSeat[];
  nicknames: Nickname[];
  /** Posts in article order. */
  posts: ScanPost[];
}

export interface ScanOptions {
  unicode: boolean;
  holderTimes: boolean;
  skipEmptyPosts: boolean;
}

/** How new games are scanned. */
export const NEW_SCAN: Readonly<ScanOptions> = { unicode: true, holderTimes: true, skipEmptyPosts: true };
/** Exactly as the Perl scanned the old data (the parity harness). */
export const PERL_SCAN: Readonly<ScanOptions> = { unicode: false, holderTimes: false, skipEmptyPosts: false };

export interface ScanEvent {
  articleId: number;
  /** The seat's current holder. */
  voter: number;
  /** The player voted for, unvoted or killed; null for dawn, dusk, tally and non-players. */
  votee: number | null;
  type: ActionType;
  /** "nightfall", "No Kill", "all", "unknown:<text>", … or "". */
  misc: string;
  valid: 0 | 1;
  edited: 0 | 1;
}

export interface ScanResult {
  events: ScanEvent[];
  /**
   * Perl mode: the post the Perl would have died on (empty, or only spaces or
   * comments), where the scan stopped; null when it read every post. The
   * collector then stopped too, so nothing from the scan was saved.
   */
  stoppedAt: number | null;
}

/** The line the Perl printed for `e`. */
export function perlLine(e: ScanEvent): string {
  return `${e.articleId},${e.voter},${e.votee ?? ''},${e.type},${e.misc},${e.valid},${e.edited}`;
}

/** Perl's truth: '' and '0' are false. */
const perlTrue = (s: string | undefined): s is string => s !== undefined && s !== '' && s !== '0';

const asciiLower = (s: string): string => s.replace(/[A-Z]/g, (c) => c.toLowerCase());
const perlTrim = (s: string): string => s.replace(/^[ \t\n\r\f\v]+|[ \t\n\r\f\v]+$/g, '');
const IMG = /<img src=[^\n]*\/([^\n]*?)\.gif[^\n]*?>/i;
const OLD_TALLY = /The Cassandra Automatic Vote Tally System/;

interface Turn {
  current: number;
  start: number | null;
  end: number;
}

export function scanPosts(input: ScanInput, options: ScanOptions): ScanResult {
  const { unicode } = options;
  // How the Perl held text: database names arrived lower-cased by SQL, as bytes.
  const fromDb = unicode ? (s: string) => s.normalize('NFC') : utf8Bytes;
  const dbLower = (s: string) => fromDb(s.normalize('NFC').toLowerCase());
  const lower = unicode ? (s: string) => s.toLowerCase() : asciiLower;

  const moderators = new Map<number, string>();
  for (const m of input.moderators) moderators.set(m.userId, dbLower(m.name));
  moderators.set(CASSANDRA_USER_ID, 'cassandra project');

  const short = new Map<string, string>();
  const long = new Map<string, string>();
  for (const n of input.nicknames) {
    const abbrev = lower(fromDb(n.abbrev));
    const real = lower(fromDb(n.name));
    short.set(real, abbrev);
    long.set(abbrev, real);
  }

  const ids = new Map<string, number>();
  const names = new Map<number, string>();
  const playerList: string[] = [];
  for (const p of input.living) {
    const name = dbLower(p.name);
    ids.set(name, p.userId);
    names.set(p.userId, name);
    playerList.push(name);
    const alias = p.alias === null ? '' : fromDb(p.alias);
    if (perlTrue(alias) && input.game.voteByAlias) {
      ids.set(alias, p.userId);
      playerList.push(alias);
    }
    const abbrev = short.get(name);
    if (perlTrue(abbrev)) playerList.push(abbrev);
  }

  // Seats that changed hands: a former holder's exact name counts for the seat
  // (not added to the fuzzy list), and with `holderTimes`, their posts from
  // while they held it.
  const formerNames = new Set<string>();
  const pastTurns = new Map<number, Turn[]>();
  for (const seat of input.seats) {
    const turns = seat.holders;
    const current = turns.at(-1)?.userId;
    if (current === undefined || !perlTrue(names.get(current))) continue;
    for (let i = 0; i < turns.length - 1; i++) {
      const past = turns[i]!;
      if (past.userId === current) continue;
      const pastName = dbLower(past.name);
      if (!ids.has(pastName)) {
        ids.set(pastName, current);
        formerNames.add(pastName);
      }
      const end = options.holderTimes ? turns[i + 1]!.startedAt : null;
      if (end === null) continue;
      const list = pastTurns.get(past.userId) ?? [];
      list.push({ current, start: options.holderTimes ? past.startedAt : null, end });
      pastTurns.set(past.userId, list);
    }
  }

  playerList.push('nightfall', 'all', 'no kill');
  const trigram = new Trigram(playerList, { lower });

  const getMatch = (name: string): string | undefined => {
    const best = trigram.best(name);
    if (best.length !== 1) return undefined;
    const m = best[0]!;
    const real = long.get(m);
    return perlTrue(real) ? real : m;
  };

  const events: ScanEvent[] = [];
  for (const post of input.posts) {
    let userId = post.userId;
    if (!perlTrue(moderators.get(userId)) && !perlTrue(names.get(userId))) {
      for (const turn of pastTurns.get(userId) ?? []) {
        if ((turn.start === null || post.time >= turn.start) && post.time < turn.end) {
          userId = turn.current;
          break;
        }
      }
    }
    const isModerator = perlTrue(moderators.get(userId));
    if (!isModerator && !perlTrue(names.get(userId))) continue;

    const edited: 0 | 1 = post.numEdits > 0 ? 1 : 0;
    const text = postScanText(post.text, unicode);
    if (text === null) {
      if (options.skipEmptyPosts) continue;
      return { events, stoppedAt: post.articleId };
    }
    const types: ActionType[] = isModerator
      ? (OLD_TALLY.test(text) ? [] : ['dusk', 'dawn', 'killed', 'tally'])
      : ['unvote', 'vote', 'tally'];

    for (const type of types) {
      const valid: 0 | 1 = edited ? 0 : 1;
      for (const raw of findActions(text, type, unicode)) {
        let votee = lower(raw).replace(IMG, '$1');
        if (unicode) votee = unescapeScanText(votee).normalize('NFC');
        const name = votee;
        const event = (e: Partial<ScanEvent>): void => {
          events.push({ articleId: post.articleId, voter: userId, votee: null, type, misc: '', valid, edited, ...e });
        };
        if (type === 'dawn' || type === 'dusk' || type === 'tally') {
          event({ valid: 1 });
          continue;
        }
        const trimmed = perlTrim(votee);
        if (formerNames.has(trimmed)) votee = trimmed;
        let matched: string | undefined;
        const exact = ids.get(votee);
        if (exact !== undefined && exact !== 0) matched = votee;
        else matched = getMatch(votee);
        if (!perlTrue(matched)) {
          event({ misc: `unknown:${name}`, valid: 0 });
          continue;
        }
        votee = matched;
        if (type === 'vote' && votee === 'nightfall') {
          event(input.game.allowNightfall ? { misc: 'nightfall' } : { misc: 'nightfall is invalid', valid: 0 });
        } else if (type === 'vote' && votee === 'no kill') {
          event(input.game.allowNoKill ? { misc: 'No Kill' } : { misc: 'No Kill is invalid', valid: 0 });
        } else if (type === 'unvote' && votee === 'all') {
          event({ misc: 'all' });
        } else if (type === 'unvote' && votee === 'no kill') {
          event({ misc: 'No Kill' });
        } else if (type === 'vote' && votee === 'all') {
          event({ misc: `unknown:${name}`, valid: 0 });
        } else if (type === 'unvote' && votee === 'nightfall') {
          event({ misc: 'invalid unvote', valid: 0 });
        } else {
          const id = ids.get(votee) ?? null;
          event({ votee: id });
          // A killed player can't vote for the rest of the scan.
          if (type === 'killed' && id !== null) names.delete(id);
        }
      }
    }
  }
  return { events, stoppedAt: null };
}
