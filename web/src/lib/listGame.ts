// The list pages (step 7.1) get games in the API's shape (cassy-shared/api: camelCase,
// moderators as {id, name}); GameName.vue draws the phase 2 mockup's shape. This turns
// one into the other, so every list writes a game the way the old get_game() did.
import type { PlayerGame } from './player'

/** A game as the list endpoints send it: the fields GameName needs, in the API's names. */
export interface ApiListGame {
  /** The game's id (never its BGG thread number). */
  id: number
  /** The game's number, or null for games without one (shown as "*"). */
  number: number | null
  /** The BGG thread number its page is addressed by, or null (then the title isn't a link). */
  threadId: number | null
  title: string
  /** The complexity icon to show, when the list has one. */
  complex?: PlayerGame['complex']
  status?: string
  /** The moderators, shown in brackets after the title. */
  moderators?: { id: number; name: string }[]
}

/**
 * Turns a game from a list endpoint into the shape GameName.vue draws.
 * @param g - the game as the API sent it
 * @returns the same game in the phase 2 mockup's shape (snake_case thread id, moderator names)
 */
export function asPlayerGame(g: ApiListGame): PlayerGame {
  return {
    id: g.id,
    number: g.number,
    title: g.title,
    thread_id: g.threadId,
    status: (g.status ?? 'Finished') as PlayerGame['status'],
    complex: g.complex ?? null,
    automod: false,
    mods: (g.moderators ?? []).map((m) => m.name),
  }
}
