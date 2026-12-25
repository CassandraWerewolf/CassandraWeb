// Your saved choices, kept with your account (step 7.0, rebuild migration 38).
//
//   GET /api/me/prefs   → PrefsAnswer  ({prefs: null, updatedAt: null} when none yet)
//   PUT /api/me/prefs   Prefs → PrefsSaved  (the whole document; the last save wins)
//
// Logged in only. What follows you between browsers: each table's columns, sort
// and a game's own layout; the front page's panels, filter and saved filters; the
// player page's layout; the footer's sections. Column widths stay in each browser
// (they suit one screen), so `tables` has no widths. Unknown sections and fields
// are dropped; the whole document is at most 64 KB.
import { z } from 'zod';

/** The largest saved preferences document, in bytes (64 KB). */
export const PREFS_MAX_BYTES = 65_536;

const key = z.string().min(1).max(120);
const keys = z.array(key).max(200);
/** A record of `value` by table key. */
const byTable = <T extends z.ZodType>(value: T) => z.record(key, value);

/** A sort column: its key and direction (true or 'desc' sorts descending). */
const SortItem = z.object({ key, order: z.union([z.boolean(), z.enum(['asc', 'desc'])]).optional() });

/** Table preferences, by table key: hidden and shown columns, sort order, and the tables a game lays out on its own. */
export const TablesPrefs = z
  .object({
    /** Columns hidden from the table's default. */
    hidden: byTable(keys),
    /** Columns shown that the table hides by default. */
    shown: byTable(keys),
    /** The sort columns, in order. */
    sortBy: byTable(z.array(SortItem).max(20)),
    /** Tables with their own layout in one game ("game.players@3526360"). */
    own: keys,
  })
  .partial();

/** A front page filter: complexities to show, only your games, and text to match. */
const Filter = z.object({
  complexities: z.array(z.string().max(20)).max(10),
  mineOnly: z.boolean(),
  text: z.string().max(200),
});

/** Front page preferences: the panels' order, side and visibility, the current filter and named saved filters. */
export const FrontPagePrefs = z
  .object({
    layout: z.array(z.object({ id: key, shown: z.boolean(), side: z.enum(['left', 'right']) })).max(50),
    filter: Filter,
    savedFilters: z.array(z.object({ name: z.string().min(1).max(100), filter: Filter })).max(50),
  })
  .partial();

/**
 * Player page preferences: each section's column (1-4, or below) and visibility, and whether to hide empty sections.
 */
export const PlayerPagePrefs = z
  .object({
    layout: z
      .array(z.object({ id: key, shown: z.boolean(), column: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal('below')]) }))
      .max(50),
    hideEmpty: z.boolean(),
  })
  .partial();

/** Footer preferences: the keys of the sections you hid. */
export const FooterPrefs = z.object({ hidden: keys }).partial();

/**
 * Your whole saved preferences document, the body of PUT /api/me/prefs and part of GET /api/me/prefs.
 *
 * @remarks Unknown sections and fields are dropped. Column widths are not here: they stay in each browser.
 */
export const Prefs = z.object({
  /** The document's format version; always 1 for now. */
  version: z.literal(1),
  tables: TablesPrefs.optional(),
  frontPage: FrontPagePrefs.optional(),
  playerPage: PlayerPagePrefs.optional(),
  footer: FooterPrefs.optional(),
});
/** Your saved preferences, as one document. */
export type Prefs = z.infer<typeof Prefs>;
/** A preferences section's name: tables, frontPage, playerPage or footer. */
export type PrefsSection = Exclude<keyof Prefs, 'version'>;

/**
 * The answer of GET /api/me/prefs: the document and when it was saved (UTC, ISO 8601); both null before your first save.
 */
export const PrefsAnswer = z.object({ prefs: Prefs.nullable(), updatedAt: z.string().nullable() });
/** Your saved preferences and when they were saved. */
export type PrefsAnswer = z.infer<typeof PrefsAnswer>;

/** The answer of PUT /api/me/prefs: when the document was saved (UTC, ISO 8601). */
export const PrefsSaved = z.object({ updatedAt: z.string() });
/** When your preferences were saved. */
export type PrefsSaved = z.infer<typeof PrefsSaved>;

/** Table preferences, by table key. */
export type TablesPrefs = z.infer<typeof TablesPrefs>;
/** Front page preferences. */
export type FrontPagePrefs = z.infer<typeof FrontPagePrefs>;
/** Player page preferences. */
export type PlayerPagePrefs = z.infer<typeof PlayerPagePrefs>;
/** Footer preferences. */
export type FooterPrefs = z.infer<typeof FooterPrefs>;
