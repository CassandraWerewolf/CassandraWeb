// What the player pages share (step 7.3): the game shape GameName.vue draws (the
// old get_game()'s), and the old pages' "count (share%)" text. The pages read the
// API's shapes (cassy-shared/api); lib/listGame.ts turns an API game into a
// PlayerGame.
import type { Complexity } from './frontPage'
import type { GameStatus } from 'cassy-shared/api'

/** A game as the old get_game() shows it (GameName.vue). */
export interface PlayerGame {
  id: number
  number: number | null
  title: string
  thread_id: number | null
  status: GameStatus
  complex: Complexity | null
  automod: boolean
  mods: string[]
}

/**
 * The old pages' count with its share of the decided games: "60 (52%)".
 * @param count - The count, or undefined for an empty cell.
 * @param of - The total it is a share of.
 * @param share - Whether to show the share at all.
 * @returns The cell's text.
 */
export function countWithShare(count: number | undefined, of: number | undefined, share: boolean): string {
  if (count === undefined) return ''
  return share && of ? `${count} (${Math.round((count / of) * 100)}%)` : String(count)
}
