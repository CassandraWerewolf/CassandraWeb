// The vote scan of one game: reads the posts after the last one scanned,
// finds the votes and moderator actions in them (src/votes/scanner.ts), works
// out what they change (src/votes/apply.ts) and saves it all, with how far it
// read, in one transaction (procedure votes_scan_apply). A port of the vote
// part of bin/collect_posts_fast.sh: scan_posts_for_votes.pl, then
// insert_votes_db.pl. Fetching posts from BGG and posting the tally are the
// collector's (later steps).
//
// Two sets of options (Todd, 2026-12-24): NEW_VOTE_SCAN for real games, with
// the approved fixes; PERL_VOTE_SCAN, exactly what the Perl did, for the
// parity harness. Each option below is one difference.

import { callProc, type DbAccount } from '../db/callProc.ts';
import { applyEvents, handOff, type Write } from '../votes/apply.ts';
import {
  NEW_SCAN,
  PERL_SCAN,
  scanPosts,
  type ScanHolder,
  type ScanInput,
  type ScanOptions,
  type ScanPerson,
  type ScanPlayer,
  type ScanPost,
  type ScanSeat,
} from '../votes/scanner.ts';

/**
 * The vote scan's options: the scanner's, plus how the scan is saved. Each option is one difference from the old Perl.
 */
export interface VoteScanOptions extends ScanOptions {
  /** The comma in an unknown vote's text no longer shifts its fields (src/votes/apply.ts). */
  fixComma: boolean;
  /**
   * A seat marked 'Alive' counts as living. The Perl counted only seats with
   * no death phase, so a seat set to 'Alive' couldn't vote. On for new games
   * (Todd, 2026-12-24); off for the parity run.
   */
  aliveIsLiving: boolean;
  /**
   * Whether a [killed] in a sub-thread (a game with no number, or status
   * 'Sub-Thread') is saved, on the seat the person holds in the sub-thread:
   *   'never'     dropped in every sub-thread (new games, until Todd decides
   *               where such a death belongs; 2026-12-24)
   *   'numbered'  the Perl: saved only in a game with a number (it found the
   *               seat through the view Players_result, which leaves
   *               unnumbered games out; 13 old vote-counter sub-threads have
   *               a number)
   *   'always'    saved in every sub-thread
   * A dropped death still aims night orders at the victim, as in the Perl.
   */
  subThreadDeaths: 'never' | 'numbered' | 'always';
  /**
   * Save a vote's valid and edited fields as the old database did (no strict
   * mode): text becomes its leading number, or 0; a missing one makes the
   * insert fail, so the vote is dropped. Only matters with fixComma off.
   */
  looseValues: boolean;
}

/** The options for real games: every approved fix on. */
export const NEW_VOTE_SCAN: Readonly<VoteScanOptions> = {
  ...NEW_SCAN,
  fixComma: true,
  aliveIsLiving: true,
  subThreadDeaths: 'never',
  looseValues: false,
};

/** The options that do exactly what the Perl did, for the parity harness. */
export const PERL_VOTE_SCAN: Readonly<VoteScanOptions> = {
  ...PERL_SCAN,
  fixComma: false,
  aliveIsLiving: false,
  subThreadDeaths: 'numbered',
  looseValues: true,
};

/** Posts read per call of votes_scan_posts. */
const PAGE = 500;

interface GameRow {
  game_id: number;
  number: number | null;
  status: string;
  auto_vt: string;
  vote_by_alias: string;
  allow_nightfall: string;
  allow_nolynch: string;
  phase: string;
  day: number;
  phys_reset_moves: string;
  votes_scanned_to: number | null;
  /** 1: a tally waits to be posted (Games.updated_tally). */
  updated_tally: number;
}

interface PersonRow {
  kind: 'moderator' | 'holder';
  seat_id: number | null;
  holder_number: number | null;
  is_current: number | null;
  user_id: number;
  name: string;
  alias: string | null;
  death_phase: string | null;
  death_day: number | null;
  started_at: string | null;
  signer_id: number | null;
}

interface PostRow {
  article_id: number;
  user_id: number;
  time_stamp: string;
  text: string;
  num_edits: number;
}

/** What one game's vote scan did. */
export interface VoteScanResult {
  gameId: number;
  /** Why nothing was scanned: the game has no vote counter. */
  skipped?: 'no_vote_counter';
  /** Posts read. */
  posts: number;
  /** Actions found. */
  events: number;
  /** Changes saved. */
  writes: number;
  /** PERL mode: the post the Perl would have died on (nothing was saved but the scan place). */
  stoppedAt: number | null;
  /** The game after the save. */
  phase: string;
  day: number;
  /** 1: a tally post is due. */
  updatedTally: number | null;
  votesScannedTo: number | null;
}

/** Options for one vote scan run. */
export interface RunVoteScanOptions {
  options?: Readonly<VoteScanOptions>;
  /** Read no post after this one (the parity harness replays a game in the Perl's rounds). */
  upTo?: number | undefined;
  /** The database account to run as (default jobs). */
  account?: DbAccount;
}

/**
 * Whether a seat counts as living: no death phase (or 'Alive' too, with `aliveIsLiving`) and no
 * death day (0 counts as none: the Perl compared '' as a number).
 */
export function isLiving(deathPhase: string | null, deathDay: number | null, aliveIsLiving: boolean): boolean {
  const phase = deathPhase ?? '';
  return (phase === '' || (aliveIsLiving && phase === 'Alive')) && (deathDay === null || deathDay === 0);
}

/** What the old database (no strict mode) stored for text put in a tinyint column; null: the insert failed. */
export function looseTinyint(v: number | string | null): number | null {
  if (v === null) return null;
  if (typeof v === 'number') return v;
  const m = /^\s*([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)/.exec(v);
  if (!m) return 0;
  const n = Number(m[1]);
  const r = Math.sign(n) * Math.round(Math.abs(n));
  return Math.max(-128, Math.min(127, r));
}

/** The scanner's input from the procedures' rows. */
export function scanInput(game: GameRow, people: PersonRow[], nicknames: { nickname: string; name: string }[], posts: PostRow[], aliveIsLiving: boolean): ScanInput {
  const moderators: ScanPerson[] = [];
  const living: (ScanPlayer & { seat: number })[] = [];
  const seats = new Map<number, ScanHolder[]>();
  const livingSeats = new Set<number>();
  for (const p of people) {
    if (p.kind === 'moderator') {
      moderators.push({ userId: p.user_id, name: p.name });
      continue;
    }
    const seat = p.seat_id!;
    const holders = seats.get(seat) ?? [];
    holders.push({
      userId: p.user_id,
      name: p.name,
      startedAt: p.holder_number === 1 || p.started_at === null ? null : Date.parse(p.started_at),
    });
    seats.set(seat, holders);
    if (Number(p.is_current) === 1 && isLiving(p.death_phase, p.death_day, aliveIsLiving)) {
      living.push({ userId: p.user_id, name: p.name, alias: p.alias, seat });
      livingSeats.add(seat);
    }
  }
  // The Perl read living players in user id order.
  living.sort((a, b) => a.userId - b.userId || a.seat - b.seat);
  // Every seat (the Perl way reads only those that changed hands; `seatTurns` reads them all).
  const allSeats: ScanSeat[] = [...seats].map(([seatId, holders]) => ({ seatId, living: livingSeats.has(seatId), holders }));
  const scanPostsIn: ScanPost[] = posts.map((p) => ({
    articleId: p.article_id,
    userId: p.user_id,
    time: Date.parse(p.time_stamp),
    text: p.text,
    numEdits: p.num_edits,
  }));
  return {
    game: {
      voteByAlias: game.vote_by_alias === 'Yes',
      allowNightfall: game.allow_nightfall === 'Yes',
      allowNoKill: game.allow_nolynch === 'Yes',
    },
    living: living.map(({ userId, name, alias }) => ({ userId, name, alias })),
    moderators,
    seats: allSeats,
    nicknames: nicknames.map((n) => ({ abbrev: n.nickname, name: n.name })),
    posts: scanPostsIn,
  };
}

/** A sub-thread: no game number (all 83 old vote-counter games without one are sub-threads), or the status says so. */
export function isSubThread(game: { number: number | null; status: string }): boolean {
  return !game.number || game.status === 'Sub-Thread';
}

/** The writes as votes_scan_apply reads them (snake_case JSON); with looseValues, as the old database stored them. */
export function writesJson(
  writes: readonly Write[],
  options: Pick<VoteScanOptions, 'looseValues' | 'subThreadDeaths'>,
  game: { number: number | null; status: string },
): string {
  const out: Record<string, unknown>[] = [];
  for (const w of writes) {
    switch (w.kind) {
      case 'reset_moves':
        out.push({ kind: w.kind });
        break;
      case 'game_set':
        out.push({ kind: w.kind, phase: w.phase, day: w.day, updated_tally: w.updatedTally });
        break;
      case 'day_log':
        out.push({ kind: w.kind, phase: w.phase, day: w.day, article_id: w.articleId });
        break;
      case 'night_targets':
        out.push({ kind: w.kind, votee: w.votee });
        break;
      case 'death':
        if (!game.number && options.subThreadDeaths !== 'always') break;
        if (options.subThreadDeaths === 'never' && isSubThread(game)) break;
        out.push({ kind: w.kind, votee: w.votee, death_phase: w.deathPhase, death_day: w.deathDay, ...(w.seat === undefined ? {} : { seat: w.seat }) });
        break;
      case 'close':
        out.push({ kind: w.kind, day: w.day, voter: w.voter });
        break;
      case 'vote': {
        let valid = w.valid;
        let edited = w.edited;
        if (options.looseValues) {
          valid = looseTinyint(valid);
          edited = looseTinyint(edited);
          if (valid === null || edited === null) break; // the old insert failed
        } else if (typeof valid !== 'number' || typeof edited !== 'number') {
          throw new Error(`vote scan: post ${w.articleId}: valid and edited must be numbers`);
        }
        out.push({
          kind: w.kind,
          article_id: w.articleId,
          day: w.day,
          voter: w.voter,
          votee: w.votee,
          type: w.type,
          misc: w.misc,
          valid,
          edited,
        });
        break;
      }
    }
  }
  return JSON.stringify(out);
}

/** Scans one game's new posts and saves what they change. */
export async function runVoteScan(gameId: number, run: RunVoteScanOptions = {}): Promise<VoteScanResult> {
  const options = run.options ?? NEW_VOTE_SCAN;
  const account = run.account ?? 'jobs';
  const [game] = await callProc<GameRow>(account, 'votes_scan_game', [gameId]);
  if (!game) throw new Error(`vote scan: game ${gameId}: no row`);
  const base: VoteScanResult = {
    gameId,
    posts: 0,
    events: 0,
    writes: 0,
    stoppedAt: null,
    phase: game.phase,
    day: game.day,
    updatedTally: null,
    votesScannedTo: game.votes_scanned_to,
  };
  if (game.auto_vt === 'No') return { ...base, skipped: 'no_vote_counter' };

  const posts: PostRow[] = [];
  let after = game.votes_scanned_to;
  for (;;) {
    const page = await callProc<PostRow>(account, 'votes_scan_posts', [gameId, after, PAGE]);
    for (const p of page) {
      if (run.upTo !== undefined && p.article_id > run.upTo) break;
      posts.push(p);
    }
    const last = page.at(-1);
    if (page.length < PAGE || last === undefined || (run.upTo !== undefined && last.article_id >= run.upTo)) break;
    after = last.article_id;
  }
  // No new posts: the tally flag as it stands, so one that waits (a moderator's
  // recount, or a post that failed) is still posted, as the old collector did.
  if (posts.length === 0) return { ...base, updatedTally: Number(game.updated_tally) };

  const [people, nicknames] = await Promise.all([
    callProc<PersonRow>(account, 'votes_scan_people', [gameId]),
    callProc<{ nickname: string; name: string }>(account, 'votes_nicknames', []),
  ]);
  const scan = scanPosts(scanInput(game, people, nicknames, posts, options.aliveIsLiving), options);
  let writes: Write[] = [];
  if (scan.stoppedAt === null) {
    const handed = handOff(scan.events, options.fixComma);
    writes = applyEvents({ day: game.day, phase: game.phase, physResetMoves: game.phys_reset_moves }, handed).writes;
  }
  const json = writesJson(writes, options, game);
  const to = posts.at(-1)!.article_id;
  const [saved] = await callProc<{ phase: string; day: number; updated_tally: number; votes_scanned_to: number }>(
    account,
    'votes_scan_apply',
    [gameId, game.votes_scanned_to, to, game.day, game.phase, json],
  );
  return {
    ...base,
    posts: posts.length,
    events: scan.events.length,
    writes: (JSON.parse(json) as unknown[]).length,
    stoppedAt: scan.stoppedAt,
    phase: saved?.phase ?? game.phase,
    day: saved?.day ?? game.day,
    updatedTally: saved?.updated_tally ?? null,
    votesScannedTo: saved?.votes_scanned_to ?? to,
  };
}
