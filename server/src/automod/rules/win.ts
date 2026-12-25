// The end of the game (old count_for_parity and the end of bin/automod.pl),
// checked after each step's deaths. Wolves are the living seats whose role
// counts for parity (see seatRole); hunters the living non-wolves who play
// the hunter.
//   - no wolves left: Good wins;
//   - wolves as many as the rest, or more: Good wins if the hunters are as
//     many as the wolves, else Evil wins.
//
// Fixed old bugs: wolves overtaking the rest (a Brutal chain) ends the game
// (4: only exact equality did); hunters and parity by the role played now (7).

import { seatRole, type RuleSeat, type RuleTemplate } from './model.ts';

/** How a game ended: the winning side and Cassandra's game over post. */
export interface GameEnd {
  /** The winning side. */
  winner: 'Good' | 'Evil';
  /** The thread post. */
  text: string;
}

/**
 * Whether the game is over: every wolf dead (Good wins), or the living
 * parity roles at or above the rest (Evil wins, unless the living hunters
 * are as many as the wolves: then a hunter kills the last wolf and Good wins).
 *
 * @param template - the game's template (roles, parity)
 * @param seats - every seat, alive or dead, after this step's deaths
 * @returns the winner and the post, or null while the game goes on
 */
export function gameEnd(template: RuleTemplate, seats: readonly RuleSeat[]): GameEnd | null {
  let wolves = 0;
  let others = 0;
  let hunters = 0;
  for (const s of seats) {
    const r = seatRole(s, template);
    if (!s.alive || !r) continue;
    if (r.parity) {
      wolves++;
    } else {
      others++;
      if (r.key === 'hunter') hunters++;
    }
  }
  if (wolves === 0) return { winner: 'Good', text: 'Game Over.\nVillage has killed all the wolves.' };
  if (wolves >= others) {
    return hunters >= wolves
      ? { winner: 'Good', text: 'Game Over.\nHunter kills the final wolf.' }
      : { winner: 'Evil', text: 'Game Over.\nWolves have reached parity.' };
  }
  return null;
}
