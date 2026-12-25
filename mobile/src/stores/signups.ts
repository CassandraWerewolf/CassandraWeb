import { useQuery } from '@pinia/colada'
import type { Complexity, Signup } from 'cassy-shared/api'
import { signupsQuery } from 'cassy-shared/queries'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { errorMessage } from '@/lib/errors'
import { sortSignups, type SignupSort } from '@/lib/signups'
import { useSessionStore } from './session'

/** The player's sign-up filters, kept on this device between visits. */
interface SignupFilters {
  hideStale: boolean
  /** Complexity levels to show; empty = all. */
  levels: Complexity[]
  sort: SignupSort
}
const DEFAULTS: SignupFilters = { hideStale: true, levels: [], sort: 'start' }
const STORAGE_KEY = 'cassandra.signupFilters'

function savedFilters(): SignupFilters {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<SignupFilters> | null
    return { ...DEFAULTS, ...saved }
  } catch {
    return { ...DEFAULTS }
  }
}

/** A sign-up the server calls stale (start date long past, full or open too long). */
const isStale = (s: Signup) => s.staleReason !== null

/**
 * Games open for sign-up (GET /api/signups, the shared `signupsQuery`), and the
 * player's filters and sort. The Sign-ups tab and the home screen's strip both
 * show `shown`, so they always agree.
 */
export const useSignupsStore = defineStore('signups', () => {
  const session = useSessionStore()
  const query = useQuery(() => ({ ...signupsQuery, enabled: session.status === 'in' }))
  const list = computed<Signup[]>(() => query.data.value ?? [])
  const loaded = computed(() => query.data.value !== undefined)
  const error = computed(() => (query.error.value ? errorMessage(query.error.value) : null))

  const start = savedFilters()
  const hideStale = ref(start.hideStale)
  const levels = ref<Complexity[]>(start.levels)
  const sort = ref<SignupSort>(start.sort)
  watch(
    [hideStale, levels, sort],
    () => {
      const value: SignupFilters = { hideStale: hideStale.value, levels: levels.value, sort: sort.value }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
    },
    { deep: true },
  )

  const staleCount = computed(() => list.value.filter(isStale).length)
  /** The filtered, sorted games. */
  const shown = computed(() =>
    sortSignups(
      list.value.filter((s) => !(hideStale.value && isStale(s)) && (!levels.value.length || levels.value.includes(s.complex))),
      sort.value,
    ),
  )
  /** How many settings differ from the defaults (the filters button shows a dot when any do). */
  const changedCount = computed(
    () => Number(hideStale.value !== DEFAULTS.hideStale) + Number(levels.value.length > 0) + Number(sort.value !== DEFAULTS.sort),
  )

  function resetFilters() {
    hideStale.value = DEFAULTS.hideStale
    levels.value = []
    sort.value = DEFAULTS.sort
  }

  /** Loads the list again (pull to refresh). */
  async function load(): Promise<void> {
    await query.refetch()
  }

  return { list, loaded, error, load, hideStale, levels, sort, staleCount, shown, changedCount, resetFilters }
})
