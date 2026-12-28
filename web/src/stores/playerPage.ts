import type { PlayerPagePrefs } from 'cassy-shared/api'
import { defineStore } from 'pinia'
import { ref, toRaw, watch } from 'vue'
import { usePrefsStore } from './prefs'
import { useTablesStore } from './tables'

/** The player page's panels: the six game lists and the rest of the old page. */
export type PlayerPanelId =
  | 'totals'
  | 'wolfy'
  | 'links'
  | 'signedUp'
  | 'futureModded'
  | 'playing'
  | 'lastPlayed'
  | 'moderating'
  | 'lastModded'

/** Columns 1-4 (the old page's four), or full width below them. */
export type PlayerPanelColumn = 1 | 2 | 3 | 4 | 'below'

/** Where a player page panel sits and whether it shows. */
export interface PlayerPanelPlace {
  id: PlayerPanelId
  shown: boolean
  column: PlayerPanelColumn
}

/** Each player page panel's title. */
export const PLAYER_PANEL_TITLES: Record<PlayerPanelId, string> = {
  totals: 'Totals and Ranks',
  wolfy: 'Wolfy Awards',
  links: 'Links',
  signedUp: 'Currently Signed Up For',
  futureModded: 'Future Modded Games',
  playing: 'Currently Playing',
  lastPlayed: 'Last 5 Games Played',
  moderating: 'Currently Moderating',
  lastModded: 'Last 5 Games Modded',
}

/** The game lists (the panels "Hide lists with no games" can hide). */
export const PLAYER_LISTS: PlayerPanelId[] = ['signedUp', 'futureModded', 'playing', 'lastPlayed', 'moderating', 'lastModded']

/** The old page: totals, awards and links on the left, the lists in three columns. (Its
 *  Google Calendar panel was dropped: nobody active used it.) */
function defaultLayout(): PlayerPanelPlace[] {
  const at = (id: PlayerPanelId, column: PlayerPanelColumn): PlayerPanelPlace => ({ id, shown: true, column })
  return [
    at('totals', 1),
    at('wolfy', 1),
    at('links', 1),
    at('signedUp', 2),
    at('futureModded', 2),
    at('playing', 3),
    at('lastPlayed', 3),
    at('moderating', 4),
    at('lastModded', 4),
  ]
}

const STORAGE_KEY = 'cassandra.playerPage'

interface Saved {
  layout?: PlayerPanelPlace[]
  hideEmpty?: boolean
}

/** This browser's saved player page choices, or none. */
function savedPrefs(): Saved {
  try {
    return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Saved | null) ?? {}
  } catch {
    return {}
  }
}

/** The saved order, with any panel added since put where the default layout has it. */
function mergeLayout(saved: PlayerPanelPlace[]): PlayerPanelPlace[] {
  const defaults = defaultLayout()
  const known = saved.filter((p) => defaults.some((d) => d.id === p.id))
  for (const d of defaults) if (!known.some((p) => p.id === d.id)) known.push(d)
  return known
}

/**
 * The player's choices for the player page (/player/:name): which panels show, in
 * which column and order, and whether lists with no games are hidden. One layout for
 * every player's page. (The lists' columns and sort are in the tables store, as
 * "playerStats.<list>".) Kept in this browser while logged out, and with your account
 * while logged in (stores/prefs.ts).
 */
export const usePlayerPageStore = defineStore('playerPage', () => {
  const saved = savedPrefs()
  const layout = ref<PlayerPanelPlace[]>(mergeLayout(saved.layout ?? []))
  const hideEmpty = ref(saved.hideEmpty ?? false)

  const changed = usePrefsStore().register<PlayerPagePrefs>('playerPage', {
    toAccount: () => ({ layout: structuredClone(toRaw(layout.value)), hideEmpty: hideEmpty.value }),
    fromAccount: (v) => {
      if (v.layout) layout.value = mergeLayout(v.layout as PlayerPanelPlace[])
      if (v.hideEmpty !== undefined) hideEmpty.value = v.hideEmpty
    },
    loadLocal: () => {
      const local = savedPrefs()
      layout.value = mergeLayout(local.layout ?? [])
      hideEmpty.value = local.hideEmpty ?? false
    },
    saveLocal: () => localStorage.setItem(STORAGE_KEY, JSON.stringify({ layout: layout.value, hideEmpty: hideEmpty.value })),
  })
  // flush 'sync': a change made while the account's choices are being shown isn't sent back.
  watch([layout, hideEmpty], changed, { deep: true, flush: 'sync' })

  function move(id: PlayerPanelId, step: -1 | 1) {
    const i = layout.value.findIndex((p) => p.id === id)
    const j = i + step
    if (i < 0 || j < 0 || j >= layout.value.length) return
    const list = [...layout.value]
    ;[list[i], list[j]] = [list[j]!, list[i]!]
    layout.value = list
  }

  /** Back to the old page: panels, empty lists, and the lists' columns and sort. */
  function resetLayout() {
    layout.value = defaultLayout()
    hideEmpty.value = false
    useTablesStore().reset('playerStats.')
  }

  return { layout, hideEmpty, move, resetLayout }
})
