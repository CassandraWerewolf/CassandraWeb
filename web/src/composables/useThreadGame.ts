import { useQuery, useQueryCache } from '@pinia/colada'
import { gameSummaryQuery, threadGameQuery } from 'cassy-shared/queries'
import { computed, watchEffect } from 'vue'
import { useRoute } from 'vue-router'

/**
 * The game of the address /game/:thread (step 7.2): the BGG thread number in the
 * address finds the game once (decision 5.1 b). Its answer is the game's summary,
 * which goes straight into the summary's own cache entry, so the summary isn't
 * asked for again and the live stream refreshes it by its key as before. Every
 * game page (the page itself, tally, vote log, posts) starts here, and sets the
 * browser tab's title to the game's.
 */
export function useThreadGame() {
  const route = useRoute()
  /** The thread number in the address. */
  const thread = computed(() => Number(route.params.thread))
  const cache = useQueryCache()
  const byThread = useQuery(() => {
    const options = threadGameQuery(thread.value)
    return {
      ...options,
      enabled: Number.isInteger(thread.value) && thread.value > 0,
      query: async (context: Parameters<typeof options.query>[0]) => {
        const game = await options.query(context)
        cache.setQueryData(gameSummaryQuery(game.id).key, game)
        return game
      },
    }
  })
  /** The game's id, once found. */
  const gameId = computed(() => byThread.data.value?.id ?? null)
  const summary = useQuery(() => ({ ...gameSummaryQuery(gameId.value ?? 0), enabled: gameId.value !== null }))

  watchEffect(() => {
    if (summary.data.value) document.title = summary.data.value.title
  })

  return {
    thread,
    gameId,
    /** The game's summary (details, moderators, your flags), once loaded. */
    game: summary.data,
    /** The first load's error (an unknown thread, a refusal), in player-facing words. */
    error: computed(() => byThread.error.value ?? summary.error.value ?? null),
    /** The summary is there. */
    ready: computed(() => summary.data.value !== undefined),
  }
}
