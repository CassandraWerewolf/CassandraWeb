import type { FrontPagePrefs } from 'cassy-shared/api'
import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import type { Complexity } from '@/lib/frontPage'
import { PANELS, type PanelId, type Side } from '@/lib/panels'
import { usePrefsStore } from '@/stores/prefs'
import { useTablesStore } from '@/stores/tables'

/** Where a front page panel sits and whether it shows. */
export interface PanelPlace {
  id: PanelId
  shown: boolean
  side: Side
}

/** What every panel is filtered by. */
export interface Filter {
  /** Complexity levels to show; empty = all. Only panels with a Complexity column use it. */
  complexities: Complexity[]
  /** Only games you're in. */
  mineOnly: boolean
  /** Part of a title or a moderator's name. */
  text: string
}

/** A named front page filter. */
export interface SavedFilter {
  name: string
  filter: Filter
}

/** Everything kept between visits. */
interface Saved {
  layout: PanelPlace[]
  filter: Filter
  savedFilters: SavedFilter[]
}

const STORAGE_KEY = 'cassandra.frontPage'

/** A filter that shows everything. */
const emptyFilter = (): Filter => ({ complexities: [], mineOnly: false, text: '' })
/** The panels' default places. */
const defaultLayout = (): PanelPlace[] => PANELS.map((p) => ({ id: p.id, shown: p.shown, side: p.side }))

/** This browser's saved front page choices, or none. */
function savedPrefs(): Partial<Saved> {
  try {
    return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<Saved> | null) ?? {}
  } catch {
    return {}
  }
}

/**
 * The saved layout, minus panels that no longer exist, plus panels added since it was
 * saved: each new one goes in after the panel it follows by default.
 */
function mergeLayout(saved: PanelPlace[]): PanelPlace[] {
  const list = saved.filter((p) => PANELS.some((d) => d.id === p.id))
  defaultLayout().forEach((place, i) => {
    if (list.some((p) => p.id === place.id)) return
    const before = PANELS.slice(0, i).map((d) => d.id)
    let at = -1
    list.forEach((p, j) => {
      if (before.includes(p.id)) at = j
    })
    list.splice(at + 1, 0, place)
  })
  return list
}

/** A plain copy of a filter (the store's own is reactive). */
const copy = (f: Filter): Filter => JSON.parse(JSON.stringify(f)) as Filter
/** A plain deep copy of a value. */
const copyOf = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T

/**
 * The player's front-page choices: which panels show, in which column and order, the
 * current filter and saved filters. (Each panel's columns and sort are in the tables
 * store, as "front.<panel>".)
 * Kept in this browser while logged out, and with your account while logged in
 * (stores/prefs.ts).
 */
export const useFrontPageStore = defineStore('frontPage', () => {
  const saved = savedPrefs()
  const layout = ref<PanelPlace[]>(mergeLayout(saved.layout ?? []))
  const filter = ref<Filter>({ ...emptyFilter(), ...saved.filter })
  const savedFilters = ref<SavedFilter[]>(saved.savedFilters ?? [])

  const changed = usePrefsStore().register<FrontPagePrefs>('frontPage', {
    toAccount: () => ({ layout: copyOf(layout.value), filter: copy(filter.value), savedFilters: copyOf(savedFilters.value) }),
    fromAccount: (v) => {
      if (v.layout) layout.value = mergeLayout(v.layout as PanelPlace[])
      if (v.filter) filter.value = { ...emptyFilter(), ...(v.filter as Filter) }
      if (v.savedFilters) savedFilters.value = v.savedFilters as SavedFilter[]
    },
    loadLocal: () => {
      const local = savedPrefs()
      layout.value = mergeLayout(local.layout ?? [])
      filter.value = { ...emptyFilter(), ...local.filter }
      savedFilters.value = local.savedFilters ?? []
    },
    saveLocal: () => {
      const data: Saved = { layout: layout.value, filter: filter.value, savedFilters: savedFilters.value }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    },
  })
  // flush 'sync': a change made while the account's choices are being shown isn't sent back.
  watch([layout, filter, savedFilters], changed, { deep: true, flush: 'sync' })

  function move(id: PanelId, step: -1 | 1) {
    const i = layout.value.findIndex((p) => p.id === id)
    const j = i + step
    if (i < 0 || j < 0 || j >= layout.value.length) return
    const list = [...layout.value]
    ;[list[i], list[j]] = [list[j]!, list[i]!]
    layout.value = list
  }

  function saveFilter(name: string) {
    const entry = { name, filter: copy(filter.value) }
    savedFilters.value = [...savedFilters.value.filter((f) => f.name !== name), entry]
  }

  function applyFilter(name: string) {
    const found = savedFilters.value.find((f) => f.name === name)
    if (found) filter.value = { ...emptyFilter(), ...copy(found.filter) }
  }

  function deleteFilter(name: string) {
    savedFilters.value = savedFilters.value.filter((f) => f.name !== name)
  }

  function clearFilter() {
    filter.value = emptyFilter()
  }

  /** Back to today's front page: every choice except saved filters is undone. */
  function resetLayout() {
    layout.value = defaultLayout()
    useTablesStore().reset('front.')
  }

  return {
    layout,
    filter,
    savedFilters,
    move,
    saveFilter,
    applyFilter,
    deleteFilter,
    clearFilter,
    resetLayout,
  }
})
