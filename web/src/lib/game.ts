// Small helpers every game page shares: links to a player, to a player's posts in a
// game, and to a post on BGG, and the line the tally shows under its tie-breaker.

/** The tie-breaker: lhv (Longest Held Vote) or lhlv (Longest Held Last Vote). */
export type Tiebreak = 'lhv' | 'lhlv'

/** The line the tally shows under each tie-breaker. */
export const TIEBREAK_NOTE: Record<Tiebreak, string> = {
  lhv: 'Your Moderator has chosen to use the Longest Held Vote method for a tiebreaker',
  lhlv: 'Your Moderator has chosen to use the Longest Held Last Vote method for a tiebreaker',
}

/** A player's page on our site. */
export const playerUrl = (name: string) => `/player/${encodeURIComponent(name)}`
/** A player's posts in a game, on our site. */
export const postsUrl = (thread: number | string, name: string) => `/game/${thread}/${encodeURIComponent(name)}`
/** A post on BGG. */
export const articleUrl = (id: number | string) => `https://boardgamegeek.com/article/${id}#${id}`
