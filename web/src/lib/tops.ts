// The "Top 10 / 25 / 50 / All" row-count choice that list pages show above a long
// table (Fun Statistics, the ranks). The choice lives in the address as ?top=.
import type { StatTop } from 'cassy-shared/api'

/** The four choices, in the order they're shown. */
export const TOPS: readonly { value: StatTop; label: string }[] = [
  { value: '10', label: 'Top 10' },
  { value: '25', label: 'Top 25' },
  { value: '50', label: 'Top 50' },
  { value: 'all', label: 'All' },
]

/**
 * Reads the choice from the address's `top` value.
 *
 * @param value - the address's `top` value, as Vue Router gives it
 * @param fallback - the page's default when the address names none or a wrong one
 * @returns the chosen row count
 */
export function topFromQuery(value: unknown, fallback: StatTop): StatTop {
  return TOPS.find((t) => t.value === value)?.value ?? fallback
}

/**
 * Keeps the first rows of a list for the chosen row count.
 *
 * @param rows - the whole list, already in order
 * @param top - the chosen row count
 * @returns the rows to show
 */
export function topRows<T>(rows: readonly T[], top: StatTop): T[] {
  return top === 'all' ? [...rows] : rows.slice(0, Number(top))
}
