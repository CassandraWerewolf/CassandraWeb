// Works out who leads the vote, using the same rules as the server's tally
// (server/src/games/tally.ts, from the old SQL views Tally_display_lhlv and
// Tally_display_lhv).
//
// lines: the card's tally (CardTally.lines), one per player voted for, each
//   vote with its voteNumber (its place in the day: lower = cast earlier).
//   Lines that aren't a player (nightfall, No Kill …: isPlayer false) never lead.
//   Your own line is marked `mine` by the server, so it is found under an alias
//   too, where the server blanks every id.
// autoVt: the game's vote counter: 'lhlv', 'lhv' or 'No'.
//
// Tiebreaks among players tied for the most votes:
//   lhlv (Longest Held Last Vote): the player whose most recent active vote is the oldest.
//   lhv  (Longest Held Vote):      the player whose earliest active vote is the oldest.
//   No:                            everyone tied for the lead counts as leading.
//
// `ranked` lists everyone with votes in the order the tally page shows them:
// most votes first, ties in tiebreak order (LHV for lhv games, LHLV otherwise).
// Nightfall-locked votes still count.

import type { CardTallyLine, MyGame } from 'cassy-shared/api'

/** The game's vote counter: 'lhlv', 'lhv' or 'No'. */
export type AutoVt = MyGame['autoVt']

interface LineSummary {
  name: string
  mine: boolean
  total: number
  /** Active votes locked by nightfall. */
  locked: number
  lastVote: number
  firstVote: number
}

/** One player in the tally order, with their vote count. */
export interface RankedRow {
  name: string
  votes: number
  /** How many of those votes are locked by nightfall. */
  locked: number
  /** Your own line. */
  mine: boolean
}

/** Where the vote stands, for the game card: the tally order, your votes, the lead and any tiebreak. */
export interface Standing {
  /** Everyone with at least one vote, in tally order (see above). */
  ranked: RankedRow[]
  /** The name the tally shows for you (your alias in an alias game), or null when you have no line. */
  myName: string | null
  myVotes: number
  topVotes: number
  /** The names tied for the most votes. */
  tied: string[]
  /** You are among them. */
  iTied: boolean
  /** Who leads after the tiebreak. */
  leaders: string[]
  iLead: boolean
  /** Set when a tie was broken, so the card can say "tied, LHLV puts you ahead". */
  tiebreak: AutoVt | null
}

function summarize(line: CardTallyLine): LineSummary {
  const live = line.votes.filter((v) => !v.unvoted)
  const active = live.map((v) => v.voteNumber)
  return {
    name: line.name,
    mine: line.mine,
    total: active.length,
    locked: live.filter((v) => v.nightfall).length,
    lastVote: active.length ? Math.max(...active) : Infinity,
    firstVote: active.length ? Math.min(...active) : Infinity,
  }
}

/**
 * Works out who leads the vote (see above).
 *
 * @param lines - Today's tally lines, or nothing yet.
 * @param autoVt - The game's tiebreak rule.
 * @returns The order, the lead and where you stand.
 */
export function voteStanding(lines: CardTallyLine[] | null | undefined, autoVt: AutoVt): Standing {
  const rows = (lines ?? []).filter((l) => l.isPlayer).map(summarize)
  const mine = rows.find((r) => r.mine) ?? null
  const myVotes = mine?.total ?? 0
  const myName = mine?.name ?? null
  const topVotes = rows.reduce((max, r) => Math.max(max, r.total), 0)

  if (topVotes === 0) {
    return { ranked: [], myName, myVotes, topVotes, tied: [], iTied: false, leaders: [], iLead: false, tiebreak: null }
  }

  const tieKey = (r: LineSummary) => (autoVt === 'lhv' ? r.firstVote : r.lastVote)
  const ranked = rows
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total || tieKey(a) - tieKey(b))
    .map((r) => ({ name: r.name, votes: r.total, locked: r.locked, mine: r.mine }))

  const tied = rows.filter((r) => r.total === topVotes)
  let leaders: LineSummary[]
  if (tied.length > 1 && autoVt === 'lhlv') {
    leaders = [tied.reduce((a, b) => (b.lastVote < a.lastVote ? b : a))]
  } else if (tied.length > 1 && autoVt === 'lhv') {
    leaders = [tied.reduce((a, b) => (b.firstVote < a.firstVote ? b : a))]
  } else {
    leaders = tied
  }

  return {
    ranked,
    myName,
    myVotes,
    topVotes,
    tied: tied.map((r) => r.name),
    iTied: tied.some((r) => r.mine),
    leaders: leaders.map((r) => r.name),
    iLead: leaders.some((r) => r.mine),
    tiebreak: tied.length > 1 && leaders.length === 1 ? autoVt : null,
  }
}
