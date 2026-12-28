import type { GameHit } from 'cassy-shared/api'

/** One line in the menu's game list. */
export interface GameChoice {
  title: string
  /** The game's id (its page is found by its BGG thread). */
  value: number
  props: { disabled: boolean }
}

/** The menu's game list: "123) Title"; a game with no BGG thread yet has no page, so it can't be chosen. */
export function gameChoices(hits: GameHit[]): GameChoice[] {
  return hits.map((g) => ({
    title: `${g.number ? `${g.number}) ` : ''}${g.title}${g.threadId ? '' : ' (no BGG thread yet)'}`,
    value: g.id,
    props: { disabled: g.threadId === null },
  }))
}
