// One player's stats pages, in the shape web/mock/export-player.php gives it (the old
// players/show_player_stats.php, show_user_games_played.php and
// show_user_games_modded.php). For the mockup it comes from a snapshot of the dev VM
// (public/mock/player-<name>.json); in phase 5 from the API. Role, role type, side,
// death and comment are null for games still In Progress, for every viewer.
import type { Complexity } from './frontPage'
import type { GameInfo } from './game'

/** A game as the old get_game() shows it. */
export interface PlayerGame {
  id: number
  number: number | null
  title: string
  thread_id: number | null
  status: GameInfo['status']
  complex: Complexity | null
  automod: boolean
  mods: string[]
}

/** A game in one of the player page's short lists. */
export interface ListedGame {
  game: PlayerGame
  /** The player's posts in it (lists of played and moderated games). */
  posts?: number
  /** "Nov-03-26" or "When Full" (lists of games in sign-up). */
  start?: string
}

/** A result heading on the player page. */
export type Result = 'Total' | 'Won' | 'Lost' | 'Other' | 'Unknown'
/** A team: Good, Evil or Other. */
export type Side = 'Good' | 'Evil' | 'Other'

/** A game the player played, as the snapshot gives it. */
export interface PlayedGame {
  game: PlayerGame
  posts: number
  /** Set when the player came in as a replacement: whose seat, and when. */
  replaced: { name: string; on: string | null } | null
  /** Who later took over this seat from the player. */
  replaced_by: { name: string; on: string }[]
  result: Exclude<Result, 'Total'>
  role_name: string | null
  role_type: string | null
  side: Side | null
  death: string | null
  /** The player's own comment on the game: plain text on the new site. */
  comment: string | null
}

/** A player page snapshot: everything the mockup's player pages show. */
export interface PlayerData {
  name: string
  played: { games: number; rank: number | null }
  modded: { games: number; rank: number | null }
  /** The old page's count, which includes the player (see played_with_includes_self). */
  played_with: number
  played_with_includes_self: boolean
  signed_up: ListedGame[]
  future_modded: ListedGame[]
  playing: ListedGame[]
  last_played: ListedGame[]
  moderating: ListedGame[]
  last_modded: ListedGame[]
  wolfy: { award: string; year: number; award_post: number; thread_id: number | null; title: string | null }[]
  wotw_threads: number[]
  /** "Total" counts the games with a result (Won + Lost); Other and Unknown are extra. */
  results: { result: Result; count: number }[]
  results_by_side: { result: Result; side: Side; count: number }[]
  games_played: PlayedGame[]
  games_modded: { game: PlayerGame; posts: number; comment: string | null }[]
}

/** The players exported for the mockup (web/mock/export-player.php). */
export const MOCK_PLAYERS = ['xandryyte', 'Beowulf']

/**
 * Loads a player page snapshot (public/mock/player-<name>.json) for the mockup.
 * @throws Error when that player isn't in the mockup.
 */
export async function loadPlayer(name: string): Promise<PlayerData> {
  const res = await fetch(`/mock/player-${encodeURIComponent(name)}.json`)
  // The dev server answers a missing file with the app's own page, not a 404.
  if (!res.ok || !res.headers.get('content-type')?.includes('json')) {
    throw new Error(
      `${name} isn't in this mockup: only ${MOCK_PLAYERS.join(' and ')} are. Run web/mock/export-player.php for ${name} to add them (see the comment at its top).`,
    )
  }
  return (await res.json()) as PlayerData
}

/** "Won 60 (52%)": the old pages' count with its share of the decided games. */
export function countWithShare(count: number | undefined, of: number | undefined, share: boolean): string {
  if (count === undefined) return ''
  return share && of ? `${count} (${Math.round((count / of) * 100)}%)` : String(count)
}
