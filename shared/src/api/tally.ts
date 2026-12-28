// The vote tally (phase 6, the jobs branch): built from the vote counter's
// Tally rows by the server (server/src/votes/tally.ts), drawn by the pages.
// Names follow the game's vote-by-alias rule, as Cassandra's tally post.
//
//   GET /api/games/:id/tally?by=votee|voter  GameTallyQuery → GameTally
//   The card tally on GET /api/games/mine (MyGame.tally): today's lines by votee.
import { z } from 'zod';

const id = z.number().int().positive();
const count = z.number().int().nonnegative();

/** One vote on a tally line: who it came from (by votee) or went to (by voter), and its state. */
export const TallyVote = z.object({
  /** The other side: the voter on a by-votee line, the player voted for on a by-voter line; null: not a player, or hidden behind an alias. */
  id: id.nullable(),
  /** The other side is a player (its id may still be null: hidden behind an alias). */
  isPlayer: z.boolean(),
  /** The name to show: the player's name, or their alias when the game votes by alias. */
  name: z.string(),
  /** The vote's number that day: the order votes came in. */
  voteNumber: count,
  /** Taken back (the old pages struck it through). */
  unvoted: z.boolean(),
  /** The voter also voted nightfall (the old pages added '*'). */
  nightfall: z.boolean(),
});
/** One vote on a tally line. */
export type TallyVote = z.infer<typeof TallyVote>;

/** One line of a tally: a player (or a non-player choice such as nightfall) and the votes on it. */
export const TallyLine = z.object({
  /** The player; null for a vote that isn't for a player (nightfall, No Kill, …: the name is its text), or hidden behind an alias. */
  id: id.nullable(),
  /** The line is a player, not a choice such as nightfall (its id may still be null: hidden behind an alias). */
  isPlayer: z.boolean(),
  /** The name to show: the player's name or alias, or the choice's text. */
  name: z.string(),
  /** By votee: the votes still standing. By voter: every vote, taken back or not. */
  count,
  /** In vote number order. */
  votes: z.array(TallyVote),
});
/** One line of a day's tally. */
export type TallyLine = z.infer<typeof TallyLine>;

/** lhv: Longest Held Vote; lhlv: Longest Held Last Vote (also for a game with no vote counter, as the old page). */
export const TieBreak = z.enum(['lhv', 'lhlv']);
/** The game's tie-breaker: lhv (Longest Held Vote) or lhlv (Longest Held Last Vote). */
export type TieBreak = z.infer<typeof TieBreak>;

/** The query of GET /api/games/:id/tally: `by` is votee (the default) or voter. */
export const GameTallyQuery = z.object({ by: z.enum(['votee', 'voter']).default('votee') });
/** The tally query as sent (by may be left out). */
export type GameTallyQuery = z.input<typeof GameTallyQuery>;

/** The answer of GET /api/games/:id/tally: every day's tally, by votee or by voter. */
export const GameTally = z.object({
  by: z.enum(['votee', 'voter']),
  tieBreak: TieBreak,
  /** Newest day first. By votee: most votes standing first, ties by the tie-breaker. By voter: name order. */
  days: z.array(
    z.object({
      day: z.number().int(),
      lines: z.array(TallyLine),
      /** Living players with no vote standing that day (id null when aliases hide who they are). */
      notVoting: z.array(z.object({ id: id.nullable(), name: z.string() })),
    }),
  ),
});
/** A game's full vote tally, every day. */
export type GameTally = z.infer<typeof GameTally>;

/** A line of the card tally: a tally line, and whether it is you (so an alias game's card can find you). */
export const CardTallyLine = TallyLine.extend({
  /** This line is the votes on you (only you are told, on your own card). */
  mine: z.boolean(),
});
/** One line of the card tally. */
export type CardTallyLine = z.infer<typeof CardTallyLine>;

/** The card tally: today's lines by votee. */
export const CardTally = z.object({ day: z.number().int(), tieBreak: TieBreak, lines: z.array(CardTallyLine) });
/** The tally shown on a My Games card: today's lines by votee. */
export type CardTally = z.infer<typeof CardTally>;
