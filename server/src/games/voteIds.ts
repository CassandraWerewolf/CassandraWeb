// The vote log and the tally show aliases in a game that votes by alias. The
// user id beside an alias would tell anyone who is behind it, so those answers
// leave the ids out unless the viewer may know (procedure game_vote_ids_hidden:
// public aliases, the game's editors, or the game Finished). The procedures keep
// the ids, which the jobs service needs for Cassandra's tally post; this file
// takes them out on the way to a browser. Found 2026-12-25 (mobile step 8.1).

import type { CardTally, GameTally, GameVotes, TallyLine } from 'cassy-shared/api';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { callProc } from '../db/callProc.ts';

const HiddenRow = z.object({ hidden: z.union([z.boolean(), z.number()]).transform(Boolean) });

/**
 * Whether this viewer's vote log and tally must leave out user ids (procedure game_vote_ids_hidden).
 * @param auth - The request's login; logged out always hides them (those routes need a login anyway).
 * @param gameId - The game.
 * @returns True when the ids must be left out.
 */
export async function voteIdsHidden(auth: RequestAuth, gameId: number): Promise<boolean> {
  if (!auth.user) return true;
  const rows = await callProc(auth.account, 'game_vote_ids_hidden', [auth.user.id, gameId]);
  return rows.length === 0 ? true : HiddenRow.parse(rows[0]).hidden;
}

/** A tally line with its own id and its votes' ids taken out. */
function lineWithoutIds<L extends TallyLine>(line: L): L {
  return { ...line, id: null, votes: line.votes.map((v) => ({ ...v, id: null })) };
}

/**
 * A full tally with every user id taken out (lines, votes, not voting).
 * @param tally - The tally as built from the procedures.
 * @returns The same tally, ids null.
 */
export function tallyWithoutIds(tally: GameTally): GameTally {
  return {
    ...tally,
    days: tally.days.map((d) => ({
      ...d,
      lines: d.lines.map(lineWithoutIds),
      notVoting: d.notVoting.map((n) => ({ ...n, id: null })),
    })),
  };
}

/**
 * A card tally with every user id taken out.
 * @param card - Today's lines by votee.
 * @returns The same lines, ids null.
 */
export function cardTallyWithoutIds(card: CardTally): CardTally {
  return { ...card, lines: card.lines.map(lineWithoutIds) };
}

/**
 * A vote log with every user id taken out (voters, votees, not voting).
 * @param log - The vote log as built from the procedures.
 * @returns The same log, ids null.
 */
export function votesWithoutIds(log: GameVotes): GameVotes {
  return {
    days: log.days.map((d) => ({
      ...d,
      votes: d.votes.map((v) => ({ ...v, voter: { ...v.voter, id: null }, votee: v.votee === null ? null : { ...v.votee, id: null } })),
      notVoting: d.notVoting.map((n) => ({ ...n, id: null })),
    })),
  };
}
