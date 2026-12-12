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

import type { AutoVt, TallyRow } from '@/api/types'

const IGNORED_VOTEES = new Set(['nightfall'])

interface RowSummary {
  votee: string
  total: number
  lastVote: number
  firstVote: number
}

export interface Standing {
  /** Who to compare you with on the card. */
  rival: { name: string; votes: number } | null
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
  const active = row.votes.filter((v) => !v.unvoted).map((v) => v.vote_count)
  return {
    votee: row.votee,
    total: active.length,
    lastVote: active.length ? Math.max(...active) : Infinity,
    firstVote: active.length ? Math.min(...active) : Infinity,
  }
}

export function voteStanding(tally: TallyRow[] | null | undefined, me: string | undefined, autoVt: AutoVt): Standing {
  const rows = (tally ?? []).filter((r) => !IGNORED_VOTEES.has(r.votee)).map(summarize)
  const mine = rows.find((r) => r.votee === me)
  const myVotes = mine ? mine.total : 0
  const topVotes = rows.reduce((max, r) => Math.max(max, r.total), 0)

  if (topVotes === 0) {
    return { rival: null, myVotes, topVotes, tied: [], leaders: [], iLead: false, tiebreak: null }
  }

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

  // Who to compare you with: another player tied with you, else the runner-up
  // if you lead alone, else the leader.
  const others = rows.filter((r) => r.votee !== me).sort((a, b) => b.total - a.total)
  const iAmTied = !!mine && tied.includes(mine)
  const rivalRow = (iAmTied ? tied.find((r) => r.votee !== me) : null) ?? others[0]
  const rival = rivalRow ? { name: rivalRow.votee, votes: rivalRow.total } : null

  return {
    rival,
    myVotes,
    topVotes,
    tied: tied.map((r) => r.votee),
    leaders: names,
    iLead: !!me && names.includes(me),
    tiebreak: tied.length > 1 && leaders.length === 1 ? autoVt : null,
  }
}
