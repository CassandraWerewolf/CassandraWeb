// The vote tally (phase 6, the jobs branch): built from the vote counter's
// Tally rows by the server (server/src/votes/tally.ts), drawn by the pages.
// Names follow the game's vote-by-alias rule, as Cassandra's tally post.
//
//   GET /api/games/:id/tally?by=votee|voter  GameTallyQuery → GameTally
//   The card tally on GET /api/games/mine (MyGame.tally): today's lines by votee.
import { z } from 'zod';

const id = z.number().int().positive();
const count = z.number().int().nonnegative();

export const TallyVote = z.object({
  /** The other side: the voter on a by-votee line, the player voted for on a by-voter line; null: not a player. */
  id: id.nullable(),
  name: z.string(),
  /** The vote's number that day: the order votes came in. */
  voteNumber: count,
  /** Taken back (the old pages struck it through). */
  unvoted: z.boolean(),
  /** The voter also voted nightfall (the old pages added '*'). */
  nightfall: z.boolean(),
});
export type TallyVote = z.infer<typeof TallyVote>;

export const TallyLine = z.object({
  /** The player; null for a vote that isn't for a player (nightfall, No Kill, …: the name is its text). */
  id: id.nullable(),
  name: z.string(),
  /** By votee: the votes still standing. By voter: every vote, taken back or not. */
  count,
  /** In vote number order. */
  votes: z.array(TallyVote),
});
export type TallyLine = z.infer<typeof TallyLine>;

/** lhv: Longest Held Vote; lhlv: Longest Held Last Vote (also for a game with no vote counter, as the old page). */
export const TieBreak = z.enum(['lhv', 'lhlv']);
export type TieBreak = z.infer<typeof TieBreak>;

export const GameTallyQuery = z.object({ by: z.enum(['votee', 'voter']).default('votee') });
export type GameTallyQuery = z.input<typeof GameTallyQuery>;

export const GameTally = z.object({
  by: z.enum(['votee', 'voter']),
  tieBreak: TieBreak,
  /** Newest day first. By votee: most votes standing first, ties by the tie-breaker. By voter: name order. */
  days: z.array(
    z.object({
      day: z.number().int(),
      lines: z.array(TallyLine),
      notVoting: z.array(z.object({ id, name: z.string() })),
    }),
  ),
});
export type GameTally = z.infer<typeof GameTally>;

/** The card tally: today's lines by votee. */
export const CardTally = z.object({ day: z.number().int(), tieBreak: TieBreak, lines: z.array(TallyLine) });
export type CardTally = z.infer<typeof CardTally>;
