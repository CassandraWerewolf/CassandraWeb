// Works out who leads the vote, using the same rules as the SQL views
// Tally_display_lhlv and Tally_display_lhv.
//
// tally: [{ votee, votes: [{ voter, vote_count, unvoted }] }]
//   vote_count is the vote's sequence number in the day (lower = cast earlier).
// autoVt: Games.auto_vt — 'lhlv', 'lhv' or 'No'.
//
// Tiebreaks among players tied for the most votes:
//   lhlv (Longest Held Last Vote): the player whose most recent active vote is the oldest.
//   lhv  (Longest Held Vote):      the player whose earliest active vote is the oldest.
//   No:                            everyone tied for the lead counts as leading.
//
// `ranked` lists everyone with votes in the order the tally page shows them:
// most votes first, ties in tiebreak order (LHV for lhv games, LHLV otherwise,
// as show_game_tally.php does). Nightfall-locked votes still count.

import type { AutoVt, TallyRow } from '@/api/types'

const IGNORED_VOTEES = new Set(['nightfall'])

interface RowSummary {
  votee: string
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
}

/** Where the vote stands, for the game card: the tally order, your votes, the lead and any tiebreak. */
export interface Standing {
  /** Everyone with at least one vote, in tally order (see above). */
  ranked: RankedRow[]
  myVotes: number
  topVotes: number
  /** Everyone tied for the most votes. */
  tied: string[]
  /** Who leads after the tiebreak. */
  leaders: string[]
  iLead: boolean
  /** Set when a tie was broken, so the UI can say "tied, LHLV puts you ahead". */
  tiebreak: AutoVt | null
}

function summarize(row: TallyRow): RowSummary {
  const live = row.votes.filter((v) => !v.unvoted)
  const active = live.map((v) => v.vote_count)
  return {
    votee: row.votee,
    total: active.length,
    locked: live.filter((v) => v.nightfall).length,
    lastVote: active.length ? Math.max(...active) : Infinity,
    firstVote: active.length ? Math.min(...active) : Infinity,
  }
}

/**
 * Works out who leads the vote (see above).
 *
 * @param tally - Today's tally, or nothing yet.
 * @param me - The name your votes are counted under.
 * @param autoVt - The game's tiebreak rule.
 */
export function voteStanding(tally: TallyRow[] | null | undefined, me: string | undefined, autoVt: AutoVt): Standing {
  const rows = (tally ?? []).filter((r) => !IGNORED_VOTEES.has(r.votee)).map(summarize)
  const mine = rows.find((r) => r.votee === me)
  const myVotes = mine ? mine.total : 0
  const topVotes = rows.reduce((max, r) => Math.max(max, r.total), 0)

  if (topVotes === 0) {
    return { ranked: [], myVotes, topVotes, tied: [], leaders: [], iLead: false, tiebreak: null }
  }

  const tieKey = (r: RowSummary) => (autoVt === 'lhv' ? r.firstVote : r.lastVote)
  const ranked = rows
    .filter((r) => r.total > 0)
    .sort((a, b) => b.total - a.total || tieKey(a) - tieKey(b))
    .map((r) => ({ name: r.votee, votes: r.total, locked: r.locked }))

  const tied = rows.filter((r) => r.total === topVotes)
  let leaders: RowSummary[]
  if (tied.length > 1 && autoVt === 'lhlv') {
    leaders = [tied.reduce((a, b) => (b.lastVote < a.lastVote ? b : a))]
  } else if (tied.length > 1 && autoVt === 'lhv') {
    leaders = [tied.reduce((a, b) => (b.firstVote < a.firstVote ? b : a))]
  } else {
    leaders = tied
  }

  const names = leaders.map((r) => r.votee)

  return {
    ranked,
    myVotes,
    topVotes,
    tied: tied.map((r) => r.votee),
    leaders: names,
    iLead: !!me && names.includes(me),
    tiebreak: tied.length > 1 && leaders.length === 1 ? autoVt : null,
  }
}
