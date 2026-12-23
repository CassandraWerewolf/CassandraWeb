import { defineStore } from 'pinia'
import { reactive } from 'vue'
import { loadPlayer, type PlayerData } from '@/lib/player'

interface Entry {
  data: PlayerData | null
  loading: boolean
  error: string | null
}

/**
 * Players opened on this visit, by name: the stats page, games played and games modded
 * all read the same entry, so going between them doesn't load the player again.
 */
export const usePlayerStore = defineStore('player', () => {
  const players = reactive<Record<string, Entry>>({})

  function entry(name: string): Entry {
    if (!players[name]) {
      players[name] = { data: null, loading: true, error: null }
      loadPlayer(name)
        .then((d) => (players[name]!.data = d))
        .catch((e: unknown) => (players[name]!.error = e instanceof Error ? e.message : String(e)))
        .finally(() => (players[name]!.loading = false))
    }
    return players[name]!
  }

  return { entry }
})
