import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import type { Complexity } from '@/lib/frontPage'
import { PANELS, type PanelId, type Side } from '@/lib/panels'

export interface PanelPlace {
  id: PanelId
  shown: boolean
  side: Side
}

/** A column a panel is sorted by (Vuetify's v-data-table sort item). */
export interface SortItem {
  key: string
  order?: boolean | 'asc' | 'desc'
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

export interface SavedFilter {
  name: string
  filter: Filter
}

/** Everything kept between visits. */
interface Saved {
  layout: PanelPlace[]
  hiddenColumns: Partial<Record<PanelId, string[]>>
  shownColumns: Partial<Record<PanelId, string[]>>
  sortBy: Partial<Record<PanelId, SortItem[]>>
  filter: Filter
  savedFilters: SavedFilter[]
}

const STORAGE_KEY = 'cassandra.frontPage'

const emptyFilter = (): Filter => ({ complexities: [], mineOnly: false, text: '' })
const defaultLayout = (): PanelPlace[] => PANELS.map((p) => ({ id: p.id, shown: p.shown, side: p.side }))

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

/**
 * The player's front-page choices: which panels show, in which column and order, which
 * columns each panel shows, how each is sorted, the current filter and saved filters.
 * For the mockup they are kept on this device (localStorage); once logins work, a
 * logged-in player's choices are kept in their account (User_prefs) instead.
 */
export const useFrontPageStore = defineStore('frontPage', () => {
  const saved = savedPrefs()
  const layout = ref<PanelPlace[]>(mergeLayout(saved.layout ?? []))
  // Columns the player turned off, and default-hidden columns they turned on.
  const hiddenColumns = ref<Partial<Record<PanelId, string[]>>>(saved.hiddenColumns ?? {})
  const shownColumns = ref<Partial<Record<PanelId, string[]>>>(saved.shownColumns ?? {})
  const sortBy = ref<Partial<Record<PanelId, SortItem[]>>>(saved.sortBy ?? {})
  const filter = ref<Filter>({ ...emptyFilter(), ...saved.filter })
  const savedFilters = ref<SavedFilter[]>(saved.savedFilters ?? [])

  watch(
    [layout, hiddenColumns, shownColumns, sortBy, filter, savedFilters],
    () => {
      const data: Saved = {
        layout: layout.value,
        hiddenColumns: hiddenColumns.value,
        shownColumns: shownColumns.value,
        sortBy: sortBy.value,
        filter: filter.value,
        savedFilters: savedFilters.value,
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
    },
    { deep: true },
  )

  function isColumnShown(panel: PanelId, key: string, byDefault: boolean): boolean {
    if (hiddenColumns.value[panel]?.includes(key)) return false
    if (shownColumns.value[panel]?.includes(key)) return true
    return byDefault
  }

  function setColumnShown(panel: PanelId, key: string, byDefault: boolean, shown: boolean) {
    const without = (list: string[] | undefined) => (list ?? []).filter((k) => k !== key)
    hiddenColumns.value[panel] = without(hiddenColumns.value[panel])
    shownColumns.value[panel] = without(shownColumns.value[panel])
    if (shown && !byDefault) shownColumns.value[panel]!.push(key)
    if (!shown && byDefault) hiddenColumns.value[panel]!.push(key)
  }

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
    hiddenColumns.value = {}
    shownColumns.value = {}
    sortBy.value = {}
  }

  return {
    layout,
    sortBy,
    filter,
    savedFilters,
    isColumnShown,
    setColumnShown,
    move,
    saveFilter,
    applyFilter,
    deleteFilter,
    clearFilter,
    resetLayout,
  }
})
