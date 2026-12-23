import { defineStore } from 'pinia'
import { reactive } from 'vue'
import { loadGame, type GameData } from '@/lib/game'

interface Entry {
  data: GameData | null
  loading: boolean
  error: string | null
}

/**
 * Games opened on this visit, by thread: the game page, its tally and its vote log all
 * read the same entry, so going between them doesn't load the game again.
 */
export const useGameStore = defineStore('game', () => {
  const games = reactive<Record<string, Entry>>({})

  function entry(thread: string): Entry {
    if (!games[thread]) {
      games[thread] = { data: null, loading: true, error: null }
      loadGame(thread)
        .then((d) => (games[thread]!.data = d))
        .catch((e: unknown) => (games[thread]!.error = e instanceof Error ? e.message : String(e)))
        .finally(() => (games[thread]!.loading = false))
    }
    return games[thread]!
  }

  return { entry }
})
