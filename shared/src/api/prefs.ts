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

export const PREFS_MAX_BYTES = 65_536;

const key = z.string().min(1).max(120);
const keys = z.array(key).max(200);
const byTable = <T extends z.ZodType>(value: T) => z.record(key, value);

const SortItem = z.object({ key, order: z.union([z.boolean(), z.enum(['asc', 'desc'])]).optional() });

export const TablesPrefs = z
  .object({
    hidden: byTable(keys),
    shown: byTable(keys),
    sortBy: byTable(z.array(SortItem).max(20)),
    /** Tables with their own layout in one game ("game.players@3526360"). */
    own: keys,
  })
  .partial();

const Filter = z.object({
  complexities: z.array(z.string().max(20)).max(10),
  mineOnly: z.boolean(),
  text: z.string().max(200),
});

export const FrontPagePrefs = z
  .object({
    layout: z.array(z.object({ id: key, shown: z.boolean(), side: z.enum(['left', 'right']) })).max(50),
    filter: Filter,
    savedFilters: z.array(z.object({ name: z.string().min(1).max(100), filter: Filter })).max(50),
  })
  .partial();

export const PlayerPagePrefs = z
  .object({
    layout: z
      .array(z.object({ id: key, shown: z.boolean(), column: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal('below')]) }))
      .max(50),
    hideEmpty: z.boolean(),
  })
  .partial();

export const FooterPrefs = z.object({ hidden: keys }).partial();

export const Prefs = z.object({
  version: z.literal(1),
  tables: TablesPrefs.optional(),
  frontPage: FrontPagePrefs.optional(),
  playerPage: PlayerPagePrefs.optional(),
  footer: FooterPrefs.optional(),
});
export type Prefs = z.infer<typeof Prefs>;
export type PrefsSection = Exclude<keyof Prefs, 'version'>;

export const PrefsAnswer = z.object({ prefs: Prefs.nullable(), updatedAt: z.string().nullable() });
export type PrefsAnswer = z.infer<typeof PrefsAnswer>;

export const PrefsSaved = z.object({ updatedAt: z.string() });
export type PrefsSaved = z.infer<typeof PrefsSaved>;

export type TablesPrefs = z.infer<typeof TablesPrefs>;
export type FrontPagePrefs = z.infer<typeof FrontPagePrefs>;
export type PlayerPagePrefs = z.infer<typeof PlayerPagePrefs>;
export type FooterPrefs = z.infer<typeof FooterPrefs>;
