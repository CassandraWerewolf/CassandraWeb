// The vote tally: who is voted for and by whom, for one day of a game. A port
// of the old SQL function Get_tally (and bin/get_tally.pl, get_tally_inverted.pl
// for Cassandra's post). The rows come from procedure tally_rows, the
// non-voters from game_non_voters (or votes_tally_post for the post).
//
// The tally is built as data (TallyLine): the web pages draw it, and
// `tallyPostText` is the one place that turns it into text, the BBCode post
// Cassandra puts in the game's thread.
//
// As the old function:
//   - by votee: one line per player voted for (or per non-player vote:
//     nightfall, No Kill, …), with how many votes still stand and every vote
//     in vote number order, taken-back ones included (struck through in the
//     post). Lines are ordered by votes standing, most first; a tie goes to
//     the tie-breaker: lhv (Longest Held Vote) puts first the line whose
//     earliest standing vote came first; lhlv (Longest Held Last Vote) the
//     line whose latest standing vote came first. Lines with no standing vote
//     come in the order of the votee's user id, non-player votes first.
//   - by voter: one line per voter, in name order, counting every vote,
//     taken back or not.
//   - a vote for a player also voting nightfall carries a '*'.
//
// One option, a fix the parity check can turn off:
//   - `splitNonPlayers`: the old function grouped every vote that wasn't for
//     a player into one line, named after one of them ("nightfall" and
//     "No Kill" votes counted together). With it on, each text has its line.

/** The tie-breaker: lhv (Longest Held Vote) or lhlv (Longest Held Last Vote). */
export type TieBreak = 'lhv' | 'lhlv';

/** A row of procedure tally_rows. */
export interface TallyRow {
  day: number;
  voteCount: number;
  voterId: number;
  voter: string | null;
  voterRank: number;
  voteeId: number | null;
  votee: string | null;
  misc: string | null;
  unvote: boolean;
  nightfall: boolean;
}

/** A person by id and name. */
export interface Named {
  id: number;
  name: string;
}

/** One vote on a tally line. */
export interface TallyVote {
  /** The other side: the voter on a by-votee line, the player voted for on a by-voter line (null: not a player). */
  id: number | null;
  /** The other side is a player (the id may still be hidden behind an alias: server/src/games/voteIds.ts). */
  isPlayer: boolean;
  name: string;
  /** The vote's number that day. */
  voteNumber: number;
  unvoted: boolean;
  nightfall: boolean;
}

/** One line of a day's tally. */
export interface TallyLine {
  /** The player (null: a vote that isn't for a player; its text is the name). */
  id: number | null;
  /** The line is a player, not a choice such as nightfall (the id may still be hidden behind an alias). */
  isPlayer: boolean;
  name: string;
  /** by votee: the votes still standing; by voter: every vote. */
  count: number;
  votes: TallyVote[];
}

/** One day's tally, by votee and by voter, and who didn't vote. */
export interface DayTally {
  day: number;
  byVotee: TallyLine[];
  byVoter: TallyLine[];
  notVoting: Named[];
}

/** The tally's options (see the list above). */
export interface TallyOptions {
  splitNonPlayers: boolean;
}

/** The tally options for real games: every fix on. */
export const NEW_TALLY: Readonly<TallyOptions> = { splitNonPlayers: true };
/** The tally options that match the old function, for the parity check. */
export const PERL_TALLY: Readonly<TallyOptions> = { splitNonPlayers: false };

const NON_PLAYER = Symbol('non-player');

/** One day's tally from that day's tally_rows (in vote number order) and non-voters. */
export function dayTally(
  day: number,
  rows: readonly TallyRow[],
  notVoting: readonly Named[],
  tieBreak: TieBreak,
  options: Readonly<TallyOptions> = NEW_TALLY,
): DayTally {
  const sorted = [...rows].sort((a, b) => a.voteCount - b.voteCount);

  // By votee. The old GROUP BY votee: non-player votes (votee NULL, once 0)
  // in one group, first; then players by user id.
  const groups = new Map<string | number | typeof NON_PLAYER, { key: number; misc: string; rows: TallyRow[] }>();
  for (const r of sorted) {
    const k = r.voteeId ?? (options.splitNonPlayers ? `m:${r.misc ?? ''}` : NON_PLAYER);
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { key: r.voteeId ?? -1, misc: r.misc ?? '', rows: [] }));
    g.rows.push(r);
  }
  const lines: (TallyLine & { order: number; key: number })[] = [];
  for (const g of groups.values()) {
    const first = g.rows[0]!;
    const name = first.voteeId === null ? first.misc : first.votee;
    if (name === null) continue; // the old CONCAT with a NULL name dropped the line
    const standing = g.rows.filter((r) => !r.unvote).map((r) => r.voteCount);
    lines.push({
      id: first.voteeId,
      isPlayer: first.voteeId !== null,
      name,
      count: standing.length,
      votes: g.rows.flatMap((r) => (r.voter === null ? [] : [{ id: r.voterId, isPlayer: true, name: r.voter, voteNumber: r.voteCount, unvoted: r.unvote, nightfall: r.nightfall }])),
      // NULL (no standing vote) sorts first in SQL's ascending order.
      order: standing.length === 0 ? -Infinity : tieBreak === 'lhv' ? Math.min(...standing) : Math.max(...standing),
      key: g.key,
    });
  }
  lines.sort((a, b) => b.count - a.count || a.order - b.order || a.key - b.key);

  // By voter, in name order (voter_rank: the database's collation).
  const byVoterMap = new Map<number, { rank: number; line: TallyLine }>();
  for (const r of sorted) {
    if (r.voter === null) continue;
    let v = byVoterMap.get(r.voterId);
    if (!v) byVoterMap.set(r.voterId, (v = { rank: r.voterRank, line: { id: r.voterId, isPlayer: true, name: r.voter, count: 0, votes: [] } }));
    v.line.count++;
    const name = r.voteeId === null ? r.misc : r.votee;
    if (name !== null) v.line.votes.push({ id: r.voteeId, isPlayer: r.voteeId !== null, name, voteNumber: r.voteCount, unvoted: r.unvote, nightfall: r.nightfall });
  }
  const byVoter = [...byVoterMap.values()].sort((a, b) => a.rank - b.rank || a.line.id! - b.line.id!).map((v) => v.line);

  return {
    day,
    byVotee: lines.map(({ id, isPlayer, name, count, votes }) => ({ id, isPlayer, name, count, votes })),
    byVoter,
    notVoting: [...notVoting],
  };
}

/** Every day's tally, newest day first. */
export function gameTally(
  rows: readonly TallyRow[],
  notVoting: readonly (Named & { day: number })[],
  tieBreak: TieBreak,
  options: Readonly<TallyOptions> = NEW_TALLY,
): DayTally[] {
  const days = new Set<number>([...rows.map((r) => r.day), ...notVoting.map((n) => n.day)]);
  return [...days]
    .sort((a, b) => b - a)
    .map((day) =>
      dayTally(
        day,
        rows.filter((r) => r.day === day),
        notVoting.filter((n) => n.day === day).map(({ id, name }) => ({ id, name })),
        tieBreak,
        options,
      ),
    );
}

// ---------------------------------------------------------------------------
// Cassandra's post (BBCode), exactly as bin/get_tally.pl, get_tally_inverted.pl
// and bin/collect_posts_fast.sh put it together.

/**
 * What the head of Cassandra's tally post shows: the tie-breaker, living and total seats, and the day kill and night action deadlines.
 */
export interface TallyPostInfo {
  tieBreak: string;
  living: number;
  seats: number;
  /** "HH:MM:SS", BGG time; null when not set. */
  lynchTime: string | null;
  naDeadline: string | null;
}

/** MySQL's TIME_FORMAT(t, '%l:%i %p BGG'). */
export function bggClock(time: string): string {
  const [h, m] = time.split(':').map(Number) as [number, number];
  const hour = h % 24;
  return `${hour % 12 || 12}:${String(m).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'} BGG`;
}

/** One vote as the post writes it: struck through when taken back, '*' for a nightfall voter, the vote number after. */
function voteText(v: TallyVote): string {
  return v.unvoted ? `[-]${v.name}(${v.voteNumber})[/-]` : `${v.name}${v.nightfall ? '*' : ''}(${v.voteNumber})`;
}

/** The tally lines as Get_tally(…, 'bgg') wrote them. */
export function tallyLinesText(lines: readonly TallyLine[]): string {
  return lines.map((l) => `[b]${l.name}[/b] - ${l.count} - ${l.votes.map(voteText).join(', ')}\n`).join('');
}

/** The not-voting line of the post: the names, or N/A. */
export function notVotingText(notVoting: readonly Named[]): string {
  return notVoting.length === 0 ? 'N/A' : notVoting.map((n) => n.name).join(', ');
}

/** The vote tally part (bin/get_tally.pl). */
export function tallyText(info: TallyPostInfo, tally: DayTally): string {
  let t = `[color=darkblue][b]VOTE TALLY[/b]\n\nPlayer (${info.seats > 0 ? `${info.living}/${info.seats}` : ''}) - # - Voted by\n\n`;
  t += tallyLinesText(tally.byVotee);
  t += `\nNot Voting: ${notVotingText(tally.notVoting)}\n`;
  t += "\n\nNightfall votes are denoted by an '*' after the player's name.\n\n";
  if (info.tieBreak === 'lhv') {
    t +=
      'Your Moderator has chosen to use the [b]Longest Held Vote[/b] method for a tiebreaker - This is just for Cassandra system, and there may be a different tiebreaker specified by your Moderator in the ruleset.\n';
  } else if (info.tieBreak === 'lhlv') {
    t +=
      'Your Moderator has chosen to use the [b]Longest Held Last Vote[/b] method for a tiebreaker - This is just for Cassandra system, and there may be a different tiebreaker specified by your Moderator in the ruleset.\n';
  }
  if (info.lynchTime !== null) t += `\nDusk is at [b] ${bggClock(info.lynchTime)} [/b]`;
  if (info.naDeadline !== null) t += `\nDawn is at [b] ${bggClock(info.naDeadline)} [/b]`;
  return `${t}[/color]`;
}

/** The inverted tally part (bin/get_tally_inverted.pl). */
export function invertedTallyText(tally: DayTally): string {
  return `g{[b]INVERTED TALLY[/b]\n\nVoter - # - Voted on\n\n${tallyLinesText(tally.byVoter)}\nNot Voting: ${notVotingText(tally.notVoting)}\n}g`;
}

/** The whole post, as the collector joined the two parts. */
export function tallyPostText(info: TallyPostInfo, tally: DayTally): string {
  return `${tallyText(info, tally)}\n---------------------\n\n${invertedTallyText(tally)}`;
}
