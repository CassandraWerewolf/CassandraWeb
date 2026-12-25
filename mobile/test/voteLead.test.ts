// Who leads the vote on a game card (lib/voteLead.ts): the server's tiebreak
// rules, your own line found by `mine` (so it works under an alias), and lines
// that aren't a player never leading.
import type { CardTallyLine } from 'cassy-shared/api'
import { describe, expect, it } from 'vitest'
import { voteStanding } from '@/lib/voteLead'

let nextId = 1
/**
 * A tally line with these vote numbers (a negative number: taken back).
 * @param name - the line's name
 * @param votes - vote numbers in the day
 * @param extra - other fields (mine, id)
 */
function line(name: string, votes: number[], extra: Partial<CardTallyLine> = {}): CardTallyLine {
  const live = votes.filter((v) => v > 0)
  return {
    id: nextId++,
    isPlayer: true,
    name,
    count: live.length,
    mine: false,
    votes: votes.map((v) => ({ id: 100 + Math.abs(v), isPlayer: true, name: `Voter ${Math.abs(v)}`, voteNumber: Math.abs(v), unvoted: v < 0, nightfall: false })),
    ...extra,
  }
}

describe('voteStanding', () => {
  it('has no lead before anyone votes', () => {
    expect(voteStanding(null, 'lhlv')).toMatchObject({ ranked: [], iLead: false, topVotes: 0 })
  })

  it('finds your line by mine, under an alias', () => {
    const s = voteStanding([line('Fang', [1, 3], { mine: true }), line('Howl', [2])], 'lhlv')
    expect(s.myName).toBe('Fang')
    expect(s.myVotes).toBe(2)
    expect(s.iLead).toBe(true)
    expect(s.ranked.map((r) => [r.name, r.votes, r.mine])).toEqual([
      ['Fang', 2, true],
      ['Howl', 1, false],
    ])
  })

  it('breaks a tie by the longest-held last vote (lhlv)', () => {
    // A's last vote is 4, B's is 3: B's has stood longer, so B leads.
    const s = voteStanding([line('A', [1, 4], { mine: true }), line('B', [2, 3])], 'lhlv')
    expect(s.tied.sort()).toEqual(['A', 'B'])
    expect(s.iTied).toBe(true)
    expect(s.leaders).toEqual(['B'])
    expect(s.iLead).toBe(false)
    expect(s.tiebreak).toBe('lhlv')
  })

  it('breaks a tie by the longest-held vote (lhv)', () => {
    // A's first vote is 1, B's is 2: A leads.
    const s = voteStanding([line('A', [1, 4]), line('B', [2, 3])], 'lhv')
    expect(s.leaders).toEqual(['A'])
  })

  it('leaves a tie standing when the game has no tiebreak', () => {
    const s = voteStanding([line('A', [1]), line('B', [2])], 'No')
    expect(s.leaders.sort()).toEqual(['A', 'B'])
    expect(s.tiebreak).toBeNull()
  })

  it('still works in an alias game, where every id is blank', () => {
    const blank = { id: null }
    const s = voteStanding([line('Fang', [1, 3], { ...blank, mine: true }), line('Howl', [2], blank), line('Nightfall', [4], { ...blank, isPlayer: false })], 'lhlv')
    expect(s.ranked.map((r) => [r.name, r.votes, r.mine])).toEqual([
      ['Fang', 2, true],
      ['Howl', 1, false],
    ])
    expect(s.myName).toBe('Fang')
    expect(s.iLead).toBe(true)
  })

  it('ignores votes taken back and lines that are not a player', () => {
    const s = voteStanding([line('A', [1, -2]), line('Nightfall', [3, 4], { id: null, isPlayer: false }), line('B', [5])], 'lhlv')
    expect(s.ranked.map((r) => r.name)).not.toContain('Nightfall')
    expect(s.topVotes).toBe(1)
  })
})
