// Order history for display: one line per order, grouped by day and action.
//
// The server keeps a cancel as its own order (canceled: true), newest first.
// Here each cancel is folded into the order it canceled, the newest earlier
// order for the same action, as the server's cancel picks it. Then, for each
// action, the newest order still standing is the one that counts ("In effect"
// today, "Counted" on past days); every other order was replaced by a later one.
import type { PastOrder } from 'cassy-shared/api'

/** How an order in the history ended up. */
export type OrderStatus = 'current' | 'counted' | 'replaced' | 'canceled'

/** One order in the history, with its status. */
export interface HistoryLine {
  order: PastOrder
  status: OrderStatus
  /** When it was given, or when it was canceled. */
  at: string
}

/** One action's orders on a day. */
export interface HistoryAction {
  action: string
  /** Newest first. */
  lines: HistoryLine[]
}

/** One day's orders, by action. */
export interface HistoryDay {
  day: number
  /** The action with the newest activity first. */
  actions: HistoryAction[]
}

// Actions compare as the database does: case and trailing spaces ignored.
const key = (action: string) => action.trimEnd().toLowerCase()

/**
 * Folds the orders and cancels into one line per order, grouped by day and action (see above).
 *
 * @param orders - The order history, newest first, as GET /api/games/:id/orders/history sends it.
 * @param today - The game's current day: its standing orders are "In effect", earlier days' "Counted".
 * @returns The days, newest first.
 */
export function foldHistory(orders: PastOrder[], today: number): HistoryDay[] {
  const byDay = new Map<number, PastOrder[]>()
  for (const o of orders) byDay.set(o.day, [...(byDay.get(o.day) ?? []), o])

  return [...byDay.entries()]
    .sort(([a], [b]) => b - a)
    .map(([day, list]) => {
      const byAction = new Map<string, HistoryLine[]>() // oldest first while building
      for (const o of [...list].reverse()) {
        const k = key(o.action)
        const lines = byAction.get(k) ?? []
        byAction.set(k, lines)
        if (!o.canceled) {
          lines.push({ order: o, status: 'replaced', at: o.at })
          continue
        }
        const target = [...lines].reverse().find((l) => l.status !== 'canceled')
        if (target) {
          target.status = 'canceled'
          target.at = o.at
        } else {
          // A cancel whose order isn't in the list: show it on its own.
          lines.push({ order: o, status: 'canceled', at: o.at })
        }
      }

      const actions: HistoryAction[] = []
      for (const lines of byAction.values()) {
        const last = lines[lines.length - 1]
        if (last && last.status === 'replaced') last.status = day === today ? 'current' : 'counted'
        lines.reverse()
        actions.push({ action: lines[0]!.order.action.trimEnd(), lines })
      }
      const newest = (a: HistoryAction) => Math.max(...a.lines.map((l) => Date.parse(l.at)))
      actions.sort((a, b) => newest(b) - newest(a))
      return { day, actions }
    })
}

/** Each status's label in the history. */
export const STATUS_LABEL: Record<OrderStatus, string> = {
  current: 'In effect',
  counted: 'Counted',
  replaced: 'Replaced',
  canceled: 'Canceled',
}
