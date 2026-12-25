// The player's settings, chosen in the drawer (components/SettingsDrawer.vue) and kept
// in this browser's localStorage: on the phone they belong to that phone. Read once
// when the app loads, before anything is drawn, so it never shows the defaults first.
// Defaults: theme same as the phone, BGG time, 12-hour clock.
import { ref, watch } from 'vue'
import { displayZone, hourCycle } from './time'
import { BGG_TZ } from './signups'

/** The theme choice: light, dark, or the phone's own setting. */
export type ThemeMode = 'light' | 'system' | 'dark'
type Saved = { theme?: ThemeMode; zone?: 'bgg' | 'local'; clock?: 'h12' | 'h23' }

const KEY = 'cassy-settings'

function read(): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    return saved && typeof saved === 'object' ? saved : {}
  } catch {
    return {} // private browsing or a damaged value: the defaults
  }
}
const saved = read()

function save(change: Saved) {
  Object.assign(saved, change)
  try {
    localStorage.setItem(KEY, JSON.stringify(saved))
  } catch {
    // Storage full or blocked: the choice still holds until the app reloads.
  }
}

/** The theme to start with (plugins/vuetify.ts). */
export const startTheme: ThemeMode = ['light', 'dark'].includes(saved.theme ?? '') ? saved.theme! : 'system'
/** Saves the theme choice on this device. */
export const saveTheme = (theme: ThemeMode) => save({ theme })

if (saved.zone === 'local') displayZone.value = undefined
if (saved.clock === 'h23') hourCycle.value = 'h23'
watch(displayZone, (zone) => save({ zone: zone === BGG_TZ ? 'bgg' : 'local' }))
watch(hourCycle, (cycle) => save({ clock: cycle === 'h23' ? 'h23' : 'h12' }))

/** The settings drawer, opened from the ☰ button in every page header. */
export const settingsOpen = ref(false)
