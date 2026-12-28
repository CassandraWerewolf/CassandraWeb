// The live stream's store is shared with the mobile app (cassy-shared/queries,
// liveStore.ts, phase 8.2): one stream per tab, opened once we know who you
// are and again whenever that changes, refreshing what each event touches.
// Chat lines, read pointers and typing reach the chat screens through `on`.
import { keys } from 'cassy-shared/queries'

export { useLiveStore } from 'cassy-shared/queries'

/**
 * Query keys for a game's data start with ['game', gameId] (cassy-shared/queries
 * keys.ts): a note that the game changed refreshes them all.
 * @param gameId - The game's id.
 */
export const gameKey = (gameId: number) => keys.game(gameId)
