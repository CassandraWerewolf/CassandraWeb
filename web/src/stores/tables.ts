import { defineStore } from 'pinia'
import { ref, toRaw, watch } from 'vue'

/** A column a table is sorted by (Vuetify's v-data-table sort item). */
export interface SortItem {
  key: string
  order?: boolean | 'asc' | 'desc'
}

interface Saved {
  /** Columns the player turned off, and default-hidden columns they turned on, by table. */
  hidden: Record<string, string[]>
  shown: Record<string, string[]>
  sortBy: Record<string, SortItem[]>
  /** Column widths in pixels the player dragged to, by table. */
  widths: Record<string, Record<string, number>>
  /** Tables with a layout of their own for one game ("game.players@3526360"). */
  own: string[]
}

const STORAGE_KEY = 'cassandra.tables'

/** This browser's saved table choices; on the first run, the front page's older ones taken over. */
function savedPrefs(): Saved {
  const empty: Saved = { hidden: {}, shown: {}, sortBy: {}, widths: {}, own: [] }
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Saved> | null
    if (saved) return { ...empty, ...saved }
    // First run since the front page kept these itself: take its choices over.
    const front = JSON.parse(localStorage.getItem('cassandra.frontPage') ?? 'null') as {
      hiddenColumns?: Record<string, string[]>
      shownColumns?: Record<string, string[]>
      sortBy?: Record<string, SortItem[]>
    } | null
    const prefix = (r: Record<string, unknown[]> | undefined) =>
      Object.fromEntries(Object.entries(r ?? {}).map(([k, v]) => [`front.${k}`, v]))
    return {
      hidden: prefix(front?.hiddenColumns) as Saved['hidden'],
      shown: prefix(front?.shownColumns) as Saved['shown'],
      sortBy: prefix(front?.sortBy) as Saved['sortBy'],
      widths: {},
      own: [],
    }
  } catch {
    return empty
  }
}

/**
 * Every ClassicTable's choices, by table name ("front.signupAll", "game.players"):
 * which columns show, how it's sorted, how wide its columns are and which games have
 * a layout of their own. Kept in this browser only: each device keeps its own choices
 * (Todd, 2026-12-29).
 */
export const useTablesStore = defineStore('tables', () => {
  const saved = savedPrefs()
  const hidden = ref(saved.hidden)
  const shown = ref(saved.shown)
  const sortBy = ref(saved.sortBy)
  const widths = ref(saved.widths)
  const own = ref(saved.own)

  function saveLocal() {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ hidden: hidden.value, shown: shown.value, sortBy: sortBy.value, widths: widths.value, own: own.value }),
    )
  }
  watch([hidden, shown, sortBy, widths, own], saveLocal, { deep: true })

  function isColumnShown(table: string, key: string, byDefault: boolean): boolean {
    if (hidden.value[table]?.includes(key)) return false
    if (shown.value[table]?.includes(key)) return true
    return byDefault
  }

  function setColumnShown(table: string, key: string, byDefault: boolean, show: boolean) {
    const without = (list: string[] | undefined) => (list ?? []).filter((k) => k !== key)
    hidden.value[table] = without(hidden.value[table])
    shown.value[table] = without(shown.value[table])
    if (show && !byDefault) shown.value[table]!.push(key)
    if (!show && byDefault) hidden.value[table]!.push(key)
  }

  function getSort(table: string): SortItem[] {
    return sortBy.value[table] ?? []
  }

  function setSort(table: string, value: SortItem[]) {
    sortBy.value[table] = value
  }

  /** The widths set for a table's columns; none until the player drags one. */
  function getWidths(table: string): Record<string, number> {
    return widths.value[table] ?? {}
  }

  function setWidths(table: string, value: Record<string, number>) {
    if (Object.keys(value).length) widths.value[table] = value
    else delete widths.value[table]
  }

  /**
   * The layout a table uses in one game: its own if the player gave it one, else the
   * layout every game shares.
   */
  function layoutFor(table: string, game: string | undefined): string {
    const mine = game ? `${table}@${game}` : null
    return mine && own.value.includes(mine) ? mine : table
  }

  /**
   * Give a table its own layout for one game, starting as a copy of the shared one, or
   * drop it so the game goes back to the shared layout.
   */
  function setOwnLayout(table: string, game: string, on: boolean) {
    const mine = `${table}@${game}`
    forget((k) => k === mine)
    own.value = own.value.filter((k) => k !== mine)
    if (!on) return
    const copy = <T>(list: { value: Record<string, T> }) => {
      if (list.value[table] !== undefined) list.value[mine] = structuredClone(toRaw(list.value[table]))
    }
    copy(hidden)
    copy(shown)
    copy(sortBy)
    copy(widths)
    own.value = [...own.value, mine]
  }

  function forget(match: (table: string) => boolean) {
    for (const list of [hidden, shown, sortBy, widths]) {
      list.value = Object.fromEntries(Object.entries(list.value).filter(([k]) => !match(k))) as never
    }
  }

  /** Undo every choice for the tables whose names start with this ("front."). */
  function reset(prefix: string) {
    forget((k) => k.startsWith(prefix))
    own.value = own.value.filter((k) => !k.startsWith(prefix))
  }

  return { isColumnShown, setColumnShown, getSort, setSort, getWidths, setWidths, layoutFor, setOwnLayout, reset }
})
