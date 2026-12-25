// The game page's tally (GET /api/games/:id/tally) and the card tally on
// GET /api/games/mine. The tally is built in src/votes/tally.ts.

import type { CardTally, GameTally } from 'cassy-shared/api';
import type { RequestAuth } from '../api/session.ts';
import type { DbAccount } from '../db/callProc.ts';
import { tallyWithoutIds, voteIdsHidden } from './voteIds.ts';
import { gameTally as buildGameTally, dayTally } from '../votes/tally.ts';
import { loadNonVoters, loadTallyGame, loadTallyRows, tieBreakOf } from '../votes/tallyData.ts';
import { requireGame } from './page.ts';

/** A game's full vote tally, every day, by votee or by voter (GET /api/games/:id/tally). */
export async function gameTally(auth: RequestAuth, gameId: number, by: 'votee' | 'voter'): Promise<GameTally> {
  await requireGame(auth, gameId);
  const [game, rows, nonVoters] = await Promise.all([
    loadTallyGame(auth.account, gameId),
    loadTallyRows(auth.account, gameId, null),
    loadNonVoters(auth.account, gameId),
  ]);
  const tieBreak = tieBreakOf(game?.auto_vt ?? 'No');
  const tally: GameTally = {
    by,
    tieBreak,
    days: buildGameTally(rows, nonVoters, tieBreak).map((d) => ({
      day: d.day,
      lines: by === 'votee' ? d.byVotee : d.byVoter,
      notVoting: d.notVoting,
    })),
  };
  return (await voteIdsHidden(auth, gameId)) ? tallyWithoutIds(tally) : tally;
}

/**
 * The current day's lines by votee for a player's game card.
 *
 * @param account - the database account to read with
 * @param gameId - the game
 * @param autoVt - the game's vote counter setting (No: no tally)
 * @param day - the game's current day
 * @param userId - the player whose card it is: their own line is marked `mine`
 *   (found by id, so it works in a game that votes by alias)
 * @returns the tally; null before Day 1 or with no vote counter
 */
export async function cardTally(account: DbAccount, gameId: number, autoVt: string, day: number, userId: number): Promise<CardTally | null> {
  if (autoVt === 'No' || day < 1) return null;
  const tieBreak = tieBreakOf(autoVt);
  const rows = await loadTallyRows(account, gameId, day);
  return { day, tieBreak, lines: dayTally(day, rows, [], tieBreak).byVotee.map((line) => ({ ...line, mine: line.id === userId })) };
}
