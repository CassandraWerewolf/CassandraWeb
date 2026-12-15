import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import * as api from '@/api'
import type { Signup } from '@/api/types'
import { errorMessage } from '@/lib/errors'
import { isStale, sortSignups, type SignupSort } from '@/lib/signups'

/** The player's sign-up filters, kept on this device between visits. */
interface SignupFilters {
  hideStale: boolean
  /** Complexity levels to show; empty = all. */
  levels: string[]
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

/**
 * Games open for sign-up, and the player's filters and sort. The Sign-ups tab and
 * the home screen's strip both show `shown`, so they always agree.
 */
export const useSignupsStore = defineStore('signups', () => {
  const list = ref<Signup[]>([])
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref<string | null>(null)

  const start = savedFilters()
  const hideStale = ref(start.hideStale)
  const levels = ref<string[]>(start.levels)
  const sort = ref<SignupSort>(start.sort)
  watch([hideStale, levels, sort], () => {
    const value: SignupFilters = { hideStale: hideStale.value, levels: levels.value, sort: sort.value }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(value))
  }, { deep: true })

  const staleCount = computed(() => list.value.filter((s) => isStale(s)).length)
  /** The filtered, sorted games. */
  const shown = computed(() =>
    sortSignups(
      list.value.filter(
        (s) => !(hideStale.value && isStale(s)) && (!levels.value.length || levels.value.includes(s.complex)),
      ),
      sort.value,
    ),
  )
  /** How many settings differ from the defaults (the filters button shows a dot when any do). */
  const changedCount = computed(
    () =>
      Number(hideStale.value !== DEFAULTS.hideStale) +
      Number(levels.value.length > 0) +
      Number(sort.value !== DEFAULTS.sort),
  )

  function resetFilters() {
    hideStale.value = DEFAULTS.hideStale
    levels.value = []
    sort.value = DEFAULTS.sort
  }

  async function load() {
    loading.value = true
    error.value = null
    try {
      list.value = await api.getSignups()
      loaded.value = true
    } catch (e) {
      error.value = errorMessage(e)
    } finally {
      loading.value = false
    }
  }

  return {
    list, loading, loaded, error, load,
    hideStale, levels, sort, staleCount, shown, changedCount, resetFilters,
  }
})
