import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import * as api from '@/api'
import { voteStanding, type Standing } from '@/lib/voteLead'
import type { ActionStatus, Game } from '@/api/types'
import { errorMessage } from '@/lib/errors'
import { useSessionStore } from './session'

/** A game plus what the app works out from it. */
export interface GameView extends Game {
  standing: Standing
  /** Day only: you lead the vote (red). */
  inDanger: boolean
  /** Day only: tied for the lead but the tiebreak favours someone else (amber). */
  nearMiss: boolean
}

/** Active games the player is in, each with its vote standing. */
export const useGamesStore = defineStore('games', () => {
  const session = useSessionStore()
  const list = ref<Game[]>([])
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref<string | null>(null)

  const games = computed<GameView[]>(() =>
    list.value.map((game) => {
      const me = session.me?.name
      const standing = voteStanding(game.tally, me, game.auto_vt)
      const isDay = game.phase === 'day'
      return {
        ...game,
        standing,
        inDanger: isDay && standing.iLead,
        nearMiss: isDay && !standing.iLead && !!me && standing.tied.includes(me),
      }
    }),
  )

  // Soonest deadline first; games with no deadline set last.
  const sorted = computed(() =>
    [...games.value].sort((a, b) => (a.next_deadline ?? '\uffff').localeCompare(b.next_deadline ?? '\uffff')),
  )

  async function load() {
    loading.value = true
    error.value = null
    try {
      if (!session.me) await session.load()
      list.value = await api.getActiveGames()
      loaded.value = true
    } catch (e) {
      error.value = errorMessage(e)
    } finally {
      loading.value = false
    }
  }

  function setActionStatus(gameId: number, status: ActionStatus) {
    const game = list.value.find((g) => g.id === gameId)
    if (game) game.action_status = status
  }

  return { list, games, sorted, loading, loaded, error, load, setActionStatus }
})
