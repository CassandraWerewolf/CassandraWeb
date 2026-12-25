// One game's page data, in the shape web/mock/export-game.php gives it (the old
// show_game_stats.php, show_game_tally.php and show_game_votes.php). For the mockup it
// comes from a snapshot of the dev VM (public/mock/game-<thread>.json); in phase 5 from
// the API, which sends each viewer only what they may see.
import type { Complexity } from './frontPage'

/** The tie-breaker: lhv (Longest Held Vote) or lhlv (Longest Held Last Vote). */
export type Tiebreak = 'lhv' | 'lhlv'

/** A game's details, as the snapshot gives them. */
export interface GameInfo {
  id: number
  number: number | null
  title: string
  thread_id: number
  status: 'Scheduled' | 'Sign-up' | 'In Progress' | 'Finished' | 'Sub-Thread' | 'Canceled'
  phase: string | null
  day: number | null
  deadline_speed: 'Standard' | 'Fast'
  lynch_time: string | null
  na_deadline: string | null
  day_length: string | null
  night_length: string | null
  start: string | null
  end: string | null
  /** The start day, "2026-08-18" (for the calendar links). */
  start_day: string | null
  /** The day after the game ends, or start + its usual length while it has no end (calendar links). */
  end_day_after: string | null
  /** Raw values the editors start from: "2026-09-04", "20:37" (start time, fast games), "14:00", "15:00". */
  end_day: string | null
  start_time: string | null
  dusk: string | null
  dawn: string | null
  swf: 'Yes' | 'No' | null
  max_players: number | null
  complex: Complexity | null
  winner: string | null
  description: string | null
  auto_vt: 'No' | Tiebreak
  alias_display: 'None' | 'Private' | 'Public'
  automod_id: number | null
  missing_hr: number | null
  /** Alias settings: aliases also used for votes and for physics orders. */
  vote_by_alias: 'Yes' | 'No'
  phys_by_alias: 'Yes' | 'No'
  /** The Game Order Assistant: 'on' once set up. */
  game_order: string | null
  /** Vote tally rules, set when the auto tally is turned on. */
  allow_nightfall: 'Yes' | 'No'
  allow_nolynch: 'Yes' | 'No'
}

/** A person and their post count in the game. */
export interface Poster {
  name: string
  posts: number
}

/** A replacement who took a seat, and when. */
export interface Replacement extends Poster {
  /** When they took the seat: "D2", "N0". */
  on: string
}

/** A row of the player table, as the snapshot gives it. */
export interface GamePlayer extends Poster {
  replacements: Replacement[]
  last_post: string | null
  need_replace: boolean
  alias: string | null
  alias_color: string | null
  role_name: string | null
  role_type: string | null
  team: string | null
  result_override: 'Won' | 'Lost' | null
  death_phase: string | null
  death_day: number | null
  mod_comment: string | null
  /** The player's own comment (My Comments). */
  user_comment: string | null
  /** The Game Order Assistant's setup for this seat. */
  orders: SeatOrders
}

/** A seat's order setup. */
export interface SeatOrders {
  /** Who the player may pick in their orders: none, alive, dead, all (Players.game_action). */
  choices: string | null
  /** Fits "Player: ____ Player"; commas give more than one order. */
  description: string
  /** The player may also type an order of their own. */
  own_text: boolean
  /** Players with the same group see each other's orders (wolves, masons). */
  group: string
}

/** One vote on a tally row. */
export interface Voter {
  name: string
  /** The vote's place in the day's order (1, 2, 3…), as the old tally showed it. */
  post: number | null
  nightfall: boolean
  /** Taken back later (struck through). */
  withdrawn: boolean
}

/** One row of a day's tally: the votee, the votes standing and every voter. */
export interface TallyRow {
  votee: string
  total: number
  voters: Voter[]
}

/** One day's tally and who didn't vote. */
export interface TallyDay {
  day: number
  rows: TallyRow[]
  /** Comma-separated, as the get_non_voters() function gives it. */
  not_voting: string | null
}

/** One row of the vote log. */
export interface VoteRow {
  day: number
  voter: string
  type: string
  votee: string | null
  misc: string | null
  time_stamp: string
  article_id: number
  valid: 'Yes' | 'No'
  edited: 'Yes' | 'No'
}

/** A game page snapshot: everything the mockup's game page shows. */
export interface GameData {
  exported_at: string
  game: GameInfo
  /** Auto-dusk days ("Mon, Tue"), if set. */
  game_days: string | null
  parent: { title: string; thread_id: number } | null
  sub_threads: { title: string; thread_id: number }[]
  moderators: Poster[]
  players: GamePlayer[]
  players_alive: number
  total_posts: number
  last_article_id: number | null
  chat_rooms: number
  wolfy_awards: { award: string; year: number; award_post: number }[]
  non_players: Poster[]
  /** For the editors' pickers: every role type ("" = none), and everyone who can log in. */
  role_types: string[]
  users: string[]
  /** The Game Order Assistant's choice lists. */
  order_choices: string[]
  tiebreak: Tiebreak
  last_dumped: string | null
  tally: TallyDay[]
  votes: VoteRow[]
}

/** The line the tally shows under each tie-breaker. */
export const TIEBREAK_NOTE: Record<Tiebreak, string> = {
  lhv: 'Your Moderator has chosen to use the Longest Held Vote method for a tiebreaker',
  lhlv: 'Your Moderator has chosen to use the Longest Held Last Vote method for a tiebreaker',
}

/**
 * Loads a game page snapshot (public/mock/game-<thread>.json) for the mockup.
 * @param thread - The game's BGG thread number.
 * @throws Error when there is no snapshot of that game.
 */
export async function loadGame(thread: string): Promise<GameData> {
  const res = await fetch(`/mock/game-${thread}.json`)
  // The dev server answers a missing file with the app's own page, not a 404.
  if (!res.ok || !res.headers.get('content-type')?.includes('json')) {
    throw new Error(`No snapshot of game ${thread} yet: run web/mock/export-game.php with thread ${thread} (see the comment at its top).`)
  }
  return (await res.json()) as GameData
}

/** A player's page on our site. */
export const playerUrl = (name: string) => `/player/${encodeURIComponent(name)}`
/** A player's posts in a game, on our site. */
export const postsUrl = (thread: number | string, name: string) => `/game/${thread}/${encodeURIComponent(name)}`
/** A post on BGG. */
export const articleUrl = (id: number | string) => `https://boardgamegeek.com/article/${id}#${id}`
