// Order history for display: one line per order, grouped by action.
//
// The server stores a cancel as its own row (newest first in OrderDay.orders).
// Here each cancel is folded into the order it cancelled, the newest earlier order
// for the same action, as the server's cancel picks it. Then, for each action,
// the newest order still standing is the one that counts ("In effect" today,
// "Counted" on past days); every other order was replaced by a later one.
import type { Order, OrderDay } from '@/api/types'

export type OrderStatus = 'current' | 'counted' | 'replaced' | 'cancelled'

export interface HistoryLine {
  order: Order
  status: OrderStatus
  /** When it was placed, or when it was cancelled. */
  at: string
}

export interface HistoryAction {
  desc: string
  /** Newest first. */
  lines: HistoryLine[]
}

export interface HistoryDay {
  day: number
  /** The action with the newest activity first. */
  actions: HistoryAction[]
}

// Actions compare as the database does: case and trailing spaces ignored.
const key = (desc: string) => desc.trimEnd().toLowerCase()

export function foldHistory(days: OrderDay[], today: number): HistoryDay[] {
  return days.map((d) => {
    const byAction = new Map<string, HistoryLine[]>() // oldest first while building
    for (const o of [...d.orders].reverse()) {
      const k = key(o.desc)
      const lines = byAction.get(k) ?? []
      byAction.set(k, lines)
      if (!o.cancelled) {
        lines.push({ order: o, status: 'replaced', at: o.at })
        continue
      }
      const target = [...lines].reverse().find((l) => l.status !== 'cancelled')
      if (target) {
        target.status = 'cancelled'
        target.at = o.at
      } else {
        // A cancel whose order isn't in the list: show it on its own.
        lines.push({ order: o, status: 'cancelled', at: o.at })
      }
    }

    const actions: HistoryAction[] = []
    for (const lines of byAction.values()) {
      const last = lines[lines.length - 1]
      if (last && last.status === 'replaced') last.status = d.day === today ? 'current' : 'counted'
      lines.reverse()
      actions.push({ desc: lines[0]!.order.desc.trimEnd(), lines })
    }
    const newest = (a: HistoryAction) => Math.max(...a.lines.map((l) => Date.parse(l.at)))
    actions.sort((a, b) => newest(b) - newest(a))
    return { day: d.day, actions }
  })
}

export const STATUS_LABEL: Record<OrderStatus, string> = {
  current: 'In effect',
  counted: 'Counted',
  replaced: 'Replaced',
  cancelled: 'Cancelled',
}
