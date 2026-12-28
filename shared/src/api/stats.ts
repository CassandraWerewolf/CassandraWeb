// Fun Statistics (step 5.4b).
//
//   GET /api/stats               → Stats       login: the game counts and the list of stats
//   GET /api/stats/:id?top=      StatQuery → StatResult   login: one stat's first rows
//
// Every stat is worked out ahead of time (hourly, by the jobs service) and
// these only read the stored answer; refreshedAt says when it was worked
// out (UTC). A row is an object keyed by the stat's column keys: a player
// column holds {id, name}, a game column {id, number, title, threadId}, a
// date column "YYYY-MM-DD", numbers are numbers (a percent is 0-100).
import { z } from 'zod';
import { FrontCounts } from './games.ts';

const id = z.number().int().positive();
const count = z.number().int().nonnegative();

/**
 * How a stat column's values look: a player, a game, a whole number, a decimal, a percent (0-100), a date ("YYYY-MM-DD") or text.
 */
export const StatColumnKind = z.enum(['player', 'game', 'int', 'decimal', 'percent', 'date', 'text']);
/** The kind of values in a stat column. */
export type StatColumnKind = z.infer<typeof StatColumnKind>;

/** One column of a stat: its key in each row, its heading and its kind. */
export const StatColumn = z.object({ key: z.string(), label: z.string(), kind: StatColumnKind });
/** A stat column's key, heading and kind. */
export type StatColumn = z.infer<typeof StatColumn>;

/** A player in a stat cell. */
export const StatPlayer = z.object({ id, name: z.string() });
/** A player in a stat cell. */
export type StatPlayer = z.infer<typeof StatPlayer>;

/** A game in a stat cell: its id, number, title and BGG thread id. */
export const StatGame = z.object({ id, number: z.number().int().nullable(), title: z.string(), threadId: id.nullable() });
/** A game in a stat cell. */
export type StatGame = z.infer<typeof StatGame>;

/** One cell: a player, a game, a number, a date or text. */
export const StatValue = z.union([StatPlayer, StatGame, z.number(), z.string(), z.null()]);
/** One stat cell's value. */
export type StatValue = z.infer<typeof StatValue>;

/** One stat row: each column's key to its cell value. */
export const StatRow = z.record(z.string(), StatValue);
/** One stat row, keyed by column key. */
export type StatRow = z.infer<typeof StatRow>;

/** A stat in the list to choose from. */
export const StatSummary = z.object({
  id,
  title: z.string(),
  /** How many rows the stat has in all. */
  rowCount: count,
  /** When the stat was last worked out (UTC, ISO 8601). */
  refreshedAt: z.string(),
});
/** A stat in the list to choose from. */
export type StatSummary = z.infer<typeof StatSummary>;

/** The answer of GET /api/stats: the game counts and the list of stats. */
export const Stats = z.object({
  /** The game counts shown under the page's title (on the old site: the front page). */
  counts: FrontCounts,
  /** By title. Empty until the stats are first worked out. */
  stats: z.array(StatSummary),
});
/** The Fun Statistics page's game counts and stat list. */
export type Stats = z.infer<typeof Stats>;

/** How many rows: the old page's Top 10 (the default), 25, 50 or All. */
export const StatTop = z.enum(['10', '25', '50', 'all']);
/** How many rows to fetch: 10, 25, 50 or all. */
export type StatTop = z.infer<typeof StatTop>;

/** The query of GET /api/stats/:id: how many rows (`top`, default 10). */
export const StatQuery = z.object({ top: StatTop.default('10') }).strict();
/** A stat's row-count query. */
export type StatQuery = z.infer<typeof StatQuery>;

/** The answer of GET /api/stats/:id: one stat's columns and its first rows. */
export const StatResult = z.object({
  id,
  title: z.string(),
  columns: z.array(StatColumn),
  /** All the stat's rows, whatever top asked for. */
  rowCount: count,
  /** When the stat was last worked out (UTC, ISO 8601). */
  refreshedAt: z.string(),
  rows: z.array(StatRow),
});
/** One stat's columns and rows. */
export type StatResult = z.infer<typeof StatResult>;
