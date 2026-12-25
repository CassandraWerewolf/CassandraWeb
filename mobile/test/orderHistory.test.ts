// The order history (lib/orderHistory.ts): cancels fold into the order they
// canceled, the newest standing order counts, days and actions newest first.
import type { PastOrder } from 'cassy-shared/api'
import { describe, expect, it } from 'vitest'
import { foldHistory } from '@/lib/orderHistory'

let nextId = 1
/**
 * One order or cancel.
 * @param day - the game day
 * @param minute - when it was given (minutes into the day, for ordering)
 * @param action - the action
 * @param extra - other fields (target, canceled)
 */
function order(day: number, minute: number, action: string, extra: Partial<PastOrder> = {}): PastOrder {
  return {
    id: nextId++,
    player: 'Todd',
    mine: true,
    action,
    target: 'Howl',
    daykill: false,
    note: '',
    at: new Date(Date.UTC(2026, 11, day, 0, minute)).toISOString(),
    day,
    canceled: false,
    ...extra,
  }
}

/** The history newest first, as the server sends it. */
const newestFirst = (list: PastOrder[]) => [...list].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

describe('foldHistory', () => {
  it("marks today's newest order in effect and the earlier one replaced", () => {
    const days = foldHistory(newestFirst([order(3, 1, 'Kill'), order(3, 5, 'Kill', { target: 'Fang' })]), 3)
    expect(days).toHaveLength(1)
    expect(days[0]!.actions[0]!.lines.map((l) => [l.order.target, l.status])).toEqual([
      ['Fang', 'current'],
      ['Howl', 'replaced'],
    ])
  })

  it('folds a cancel into the order it canceled', () => {
    const days = foldHistory(newestFirst([order(3, 1, 'Kill'), order(3, 2, 'Kill', { canceled: true, target: null })]), 3)
    const lines = days[0]!.actions[0]!.lines
    expect(lines).toHaveLength(1)
    expect(lines[0]!.status).toBe('canceled')
  })

  it("calls an earlier day's standing order counted, and puts days newest first", () => {
    const days = foldHistory(newestFirst([order(2, 1, 'Kill'), order(3, 1, 'Protect ')]), 3)
    expect(days.map((d) => d.day)).toEqual([3, 2])
    expect(days[1]!.actions[0]!.lines[0]!.status).toBe('counted')
    expect(days[0]!.actions[0]!.action).toBe('Protect') // trailing spaces dropped
  })

  it('matches actions as the database does, ignoring case', () => {
    const days = foldHistory(newestFirst([order(3, 1, 'kill'), order(3, 2, 'Kill')]), 3)
    expect(days[0]!.actions).toHaveLength(1)
  })
})
