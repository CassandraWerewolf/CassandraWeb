import type { TablesPrefs } from 'cassy-shared/api'
import { defineStore } from 'pinia'
import { ref, toRaw, watch } from 'vue'
import { usePrefsStore } from './prefs'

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
 * which columns show, how it's sorted and how wide its columns are. Columns, sort
 * and a game's own layout are kept in this browser while logged out and with your
 * account while logged in (stores/prefs.ts). Widths always stay in this browser:
 * widths that suit one screen don't suit another.
 */
export const useTablesStore = defineStore('tables', () => {
  const saved = savedPrefs()
  const hidden = ref(saved.hidden)
  const shown = ref(saved.shown)
  const sortBy = ref(saved.sortBy)
  const widths = ref(saved.widths)
  const own = ref(saved.own)

  const plain = <T>(v: T): T => structuredClone(toRaw(v))

  function saveLocal() {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ hidden: hidden.value, shown: shown.value, sortBy: sortBy.value, widths: widths.value, own: own.value }),
    )
  }

  const changed = usePrefsStore().register<TablesPrefs>('tables', {
    toAccount: () => ({ hidden: plain(hidden.value), shown: plain(shown.value), sortBy: plain(sortBy.value), own: plain(own.value) }),
    fromAccount: (v) => {
      hidden.value = v.hidden ?? {}
      shown.value = v.shown ?? {}
      sortBy.value = (v.sortBy ?? {}) as Saved['sortBy']
      own.value = v.own ?? []
    },
    loadLocal: () => {
      const local = savedPrefs()
      hidden.value = local.hidden
      shown.value = local.shown
      sortBy.value = local.sortBy
      widths.value = local.widths
      own.value = local.own
    },
    saveLocal,
  })
  // flush 'sync': a change made while the account's choices are being shown isn't sent back.
  watch([hidden, shown, sortBy, own], changed, { deep: true, flush: 'sync' })

  // Widths stay in this browser even while logged in: only they are written then.
  watch(
    widths,
    () => {
      if (usePrefsStore().mode === 'local') return saveLocal()
      let stored: Partial<Saved> = {}
      try {
        stored = (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Saved> | null) ?? {}
      } catch {
        // start again
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...stored, widths: widths.value }))
    },
    { deep: true },
  )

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
