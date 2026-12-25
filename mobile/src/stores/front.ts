// The front page tab: the site's front page lists (GET /api/front, the same for
// everyone) and your markers on its games (GET /api/front/markers), from the shared
// queries the desktop front page uses. A live `game` event refreshes both
// (cassy-shared/queries, refreshesFor).
import { useQuery } from '@pinia/colada'
import type { FrontMarker } from 'cassy-shared/api'
import { frontMarkersQuery, frontQuery } from 'cassy-shared/queries'
import { defineStore } from 'pinia'
import { computed } from 'vue'
import { useSessionStore } from './session'

/** No markers: a game you have nothing to do with. */
const NONE: Omit<FrontMarker, 'gameId'> = { signedUp: false, newChat: false, needsReplacement: false }

/** The front page lists and your markers on them. */
export const useFrontStore = defineStore('front', () => {
  const session = useSessionStore()
  const query = useQuery(() => ({ ...frontQuery, enabled: session.status === 'in' }))
  const markersQuery = useQuery(() => ({ ...frontMarkersQuery, enabled: session.status === 'in' }))

  /** The six panels, or null before the first answer. */
  const front = computed(() => query.data.value ?? null)
  const byGame = computed(() => new Map((markersQuery.data.value ?? []).map((m) => [m.gameId, m])))
  /** The first load failed (a sentence for people), or null. */
  const error = computed(() => (query.data.value ? null : (query.error.value?.message ?? null)))

  /**
   * Your markers on one game.
   * @param gameId - The game's id.
   */
  const markers = (gameId: number) => byGame.value.get(gameId) ?? NONE

  /** Reloads both (pull to refresh). */
  async function load(): Promise<void> {
    await Promise.all([query.refetch(), markersQuery.refetch()])
  }

  return { front, error, markers, load }
})
