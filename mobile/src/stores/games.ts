import { useQuery } from '@pinia/colada'
import type { MyGame } from 'cassy-shared/api'
import { myGamesQuery } from 'cassy-shared/queries'
import { defineStore } from 'pinia'
import { computed } from 'vue'
import { errorMessage } from '@/lib/errors'
import { voteStanding, type Standing } from '@/lib/voteLead'
import { useSessionStore } from './session'

/** A game plus what the app works out from it. */
export interface GameView extends MyGame {
  standing: Standing
  /** Day only: you lead the vote (red). */
  inDanger: boolean
  /** Day only: tied for the lead but the tiebreak favors someone else (amber). */
  nearMiss: boolean
}

/**
 * The running games you play in (GET /api/games/mine, the shared `myGamesQuery`),
 * each with its vote standing. The live stream refreshes it (a game or orders event).
 */
export const useGamesStore = defineStore('games', () => {
  const session = useSessionStore()
  const query = useQuery(() => ({ ...myGamesQuery, enabled: session.status === 'in' }))

  const games = computed<GameView[]>(() =>
    (query.data.value ?? []).map((game) => {
      const standing = voteStanding(game.tally?.lines, game.autoVt)
      const isDay = game.phase === 'day'
      return { ...game, standing, inDanger: isDay && standing.iLead, nearMiss: isDay && !standing.iLead && standing.iTied }
    }),
  )

  /** Soonest deadline first; games with no deadline set last. */
  const sorted = computed(() =>
    [...games.value].sort((a, b) => (a.nextDeadline ?? '\uffff').localeCompare(b.nextDeadline ?? '\uffff')),
  )
  const loaded = computed(() => query.data.value !== undefined)
  const error = computed(() => (query.error.value ? errorMessage(query.error.value) : null))

  /** Loads the games again (pull to refresh). */
  async function load(): Promise<void> {
    await query.refetch()
  }

  return { games, sorted, loaded, error, load }
})
