// Physics setup (step 5.7): a game's world of locations, exits, item
// templates and items, and where each seat stands. The game's moderators,
// while it is in Sign-up or In Progress (reading: its editors any time).
//
//   GET    /api/games/:id/physics                       → PhysicsSetup
//   PUT    /api/games/:id/physics/settings              PhysicsSettings → {ok}
//   PUT    /api/games/:id/physics/schedule              PhysicsSchedule → {ok}
//   POST   /api/games/:id/physics/locations             LocationInput → {id}
//   PUT    /api/games/:id/physics/locations/:loc        LocationInput → {id}
//   DELETE /api/games/:id/physics/locations/:loc        → {ok}
//   POST   /api/games/:id/physics/exits                 ExitInput → {id}
//   POST   /api/games/:id/physics/exits/all             → {created}  an exit to every place from every other
//   PUT    /api/games/:id/physics/exits/:exit           ExitInput → {id}
//   DELETE /api/games/:id/physics/exits/:exit           → {ok}
//   POST   /api/games/:id/physics/templates             TemplateInput → {id}
//   PUT    /api/games/:id/physics/templates/:tpl        TemplateInput → {id}
//   DELETE /api/games/:id/physics/templates/:tpl        → {ok}  its items too
//   POST   /api/games/:id/physics/items                 ItemInput → {id}
//   PUT    /api/games/:id/physics/items/:item           ItemInput → {id}
//   DELETE /api/games/:id/physics/items/:item           → {ok}
//   PUT    /api/games/:id/physics/seats/:seat           SeatPhysicsInput → {ok}
//   GET    /api/games/:id/physics/export                → PhysicsDocument (a JSON file)
//   POST   /api/games/:id/physics/import                PhysicsDocument → ImportResult
//   POST   /api/games/:id/physics/copy                  PhysicsCopy → ImportResult
//
// Every edit sends only the fields it changes; on add, a missing field takes
// its default. Descriptions, comments and travel text are HTML, cleaned on
// the way in and out. Placing a seat or giving an item to one also opens or
// closes its chat rooms, with Cassandra's notices.
import { z } from 'zod';

const id = z.number().int().positive();
const html = z.string().max(65_535);
const limit = z.number().int().min(0).max(9999);
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'a colour is # and six hex digits');

export const LocationVisibility = z.enum(['None', 'Search', 'Full']);
export const LocationLock = z.enum(['Off', 'On', 'Secure']);
export const ItemVisibility = z.enum(['obvious', 'hide', 'conceal', 'invis']);
export const ItemMobility = z.enum(['fixed', 'heavy', 'mobile', 'nonphys']);
export const ResetMoves = z.enum(['none', 'dawn', 'dusk']);
export const Frequency = z.enum(['7daily', '5daily', 'hourly', '2hourly', '30mins', '15mins', 'immediate']);
const DAILY = new Set(['7daily', '5daily']);

// ---- Requests ----

export const PhysicsSettings = z.strictObject({
  /** Moves per phase for each seat (0-255); null: no limit. */
  moveLimit: z.number().int().min(0).max(255).nullable(),
  /** Item actions per phase for each seat (0-255); null: no limit. */
  itemLimit: z.number().int().min(0).max(255).nullable(),
  resetMoves: ResetMoves,
});
export type PhysicsSettings = z.input<typeof PhysicsSettings>;

/** When one kind of order is processed: hour only for the daily runs. */
export const ScheduleRun = z
  .strictObject({
    frequency: Frequency,
    minute: z.number().int().min(0).max(59),
    hour: z.number().int().min(0).max(23).nullable().default(null),
  })
  .refine((r) => DAILY.has(r.frequency) === (r.hour !== null), { message: 'Daily runs need an hour; the others have none.' });

export const PhysicsSchedule = z.strictObject({
  /** Item orders; null: not processed on a schedule. */
  items: ScheduleRun.nullable(),
  /** Move orders; null: not processed on a schedule. */
  movement: ScheduleRun.nullable(),
});
export type PhysicsSchedule = z.input<typeof PhysicsSchedule>;

export const LocationInput = z
  .strictObject({
    name: z.string().max(60),
    description: html.nullable(),
    comment: html.nullable(),
    /** A room of the game, "new" (a room named after the place, with every moderator), or null. */
    room: z.union([id, z.literal('new')]).nullable(),
    /** A sub-thread of this game: standing here gives a seat in it. */
    subgame: id.nullable(),
    visibility: LocationVisibility,
    lock: LocationLock,
  })
  .partial();
export type LocationInput = z.input<typeof LocationInput>;

export const ExitLink = z.strictObject({ from: id, to: id });
export type ExitLink = z.infer<typeof ExitLink>;

export const ExitInput = z
  .strictObject({
    name: z.string().max(100),
    travelText: html.nullable(),
    comment: html.nullable(),
    /** An item template a seat must hold to pass; null: anyone. */
    key: id.nullable(),
    /** Where it leads from each place (at most one link per place); replaces the exit's links. */
    links: z
      .array(ExitLink)
      .max(5000)
      .refine((links) => new Set(links.map((l) => l.from)).size === links.length, { message: 'One link from each place at most.' }),
  })
  .partial();
export type ExitInput = z.input<typeof ExitInput>;

const itemFields = {
  name: z.string().max(100),
  description: html.nullable(),
  visibility: ItemVisibility,
  mobility: ItemMobility,
  /** A room of the game its holder joins; null: none. */
  room: id.nullable(),
  /** The name its holder shows in that room; null: their own. */
  roomAlias: z.string().max(50).nullable(),
  roomColor: color.nullable(),
};

export const TemplateInput = z.strictObject({ ...itemFields, applyToItems: z.boolean() }).partial();
export type TemplateInput = z.input<typeof TemplateInput>;

export const ItemOwner = z.union([
  z.strictObject({ seat: id }),
  z.strictObject({ user: id }),
  z.strictObject({ location: id }),
]);
export type ItemOwner = z.infer<typeof ItemOwner>;

export const ItemInput = z
  .strictObject({
    ...itemFields,
    /** Its template; on add, null or missing makes one from the item. */
    template: id.nullable(),
    /** A seat of the game, one of its moderators, a location, or null: nobody. */
    owner: ItemOwner.nullable(),
  })
  .partial();
export type ItemInput = z.input<typeof ItemInput>;

export const SeatPhysicsInput = z
  .strictObject({
    location: id.nullable(),
    moves: limit,
    moveLimit: limit.nullable(),
    itemLimit: limit.nullable(),
    /** The room physics messages go to (the seat's mod chat). */
    modChat: id.nullable(),
  })
  .partial();
export type SeatPhysicsInput = z.input<typeof SeatPhysicsInput>;

export const PhysicsCopy = z.strictObject({ fromGame: id });
export type PhysicsCopy = z.input<typeof PhysicsCopy>;

// ---- The JSON file (export and import) ----

/** A key: the id in the game it came from, used only to link the parts. */
const key = z.number().int().positive();

export const PhysicsDocument = z.strictObject({
  format: z.literal('cassandra-physics'),
  version: z.literal(1),
  settings: PhysicsSettings.optional(),
  schedule: z
    .array(z.strictObject({ type: z.enum(['item', 'movement']), frequency: Frequency, minute: z.number().int().min(0).max(59), hour: z.number().int().min(0).max(23).nullable() }))
    .max(2)
    .optional(),
  rooms: z.array(z.strictObject({ key, name: z.string().max(100) })).max(1000).default([]),
  templates: z
    .array(z.strictObject({ key, name: z.string().max(100), description: html.nullable(), visibility: ItemVisibility, mobility: ItemMobility, room: key.nullable(), roomAlias: z.string().max(50).nullable(), roomColor: color.nullable() }))
    .max(5000)
    .default([]),
  locations: z
    .array(z.strictObject({ key, name: z.string().max(60), description: html.nullable(), comment: html.nullable(), room: key.nullable(), visibility: LocationVisibility, lock: LocationLock }))
    .max(5000)
    .default([]),
  exits: z
    .array(z.strictObject({ key, name: z.string().max(100), travelText: html.nullable(), comment: html.nullable(), keyTemplate: key.nullable(), links: z.array(z.strictObject({ from: key, to: key })).max(5000) }))
    .max(5000)
    .default([]),
  items: z
    .array(z.strictObject({ template: key.nullable(), name: z.string().max(100), description: html.nullable(), visibility: ItemVisibility, mobility: ItemMobility, room: key.nullable(), roomAlias: z.string().max(50).nullable(), roomColor: color.nullable(), location: key.nullable() }))
    .max(10_000)
    .default([]),
});
export type PhysicsDocument = z.input<typeof PhysicsDocument>;

/** The largest file the import takes. */
export const PHYSICS_IMPORT_MAX_BYTES = 1_048_576;

export const ImportResult = z.object({
  rooms: z.number().int(),
  templates: z.number().int(),
  locations: z.number().int(),
  exits: z.number().int(),
  items: z.number().int(),
});
export type ImportResult = z.infer<typeof ImportResult>;

// ---- The setup page ----

export const PhysicsSetup = z.object({
  settings: z.object({
    moveLimit: z.number().int().nullable(),
    itemLimit: z.number().int().nullable(),
    resetMoves: ResetMoves,
    /** Names in notices are the seats' aliases. */
    byAlias: z.boolean(),
    /** You may change the setup now (a moderator, Sign-up or In Progress). */
    open: z.boolean(),
  }),
  schedule: z.array(
    z.object({
      type: z.enum(['item', 'movement']),
      frequency: Frequency,
      minute: z.number().int(),
      hour: z.number().int().nullable(),
      /** UTC ISO. */
      lastRun: z.string().nullable(),
    }),
  ),
  locations: z.array(
    z.object({
      id,
      name: z.string(),
      description: z.string().nullable(),
      comment: z.string().nullable(),
      roomId: id.nullable(),
      subgameId: id.nullable(),
      visibility: LocationVisibility,
      lock: LocationLock,
    }),
  ),
  exits: z.array(
    z.object({
      id,
      name: z.string(),
      travelText: z.string().nullable(),
      comment: z.string().nullable(),
      keyTemplateId: id.nullable(),
      links: z.array(ExitLink),
    }),
  ),
  templates: z.array(
    z.object({
      id,
      name: z.string(),
      description: z.string().nullable(),
      visibility: ItemVisibility,
      mobility: ItemMobility,
      roomId: id.nullable(),
      roomAlias: z.string().nullable(),
      roomColor: z.string().nullable(),
    }),
  ),
  items: z.array(
    z.object({
      id,
      templateId: id.nullable(),
      name: z.string(),
      description: z.string().nullable(),
      visibility: ItemVisibility,
      mobility: ItemMobility,
      roomId: id.nullable(),
      roomAlias: z.string().nullable(),
      roomColor: z.string().nullable(),
      seatId: id.nullable(),
      userId: id.nullable(),
      locId: id.nullable(),
    }),
  ),
  seats: z.array(
    z.object({
      id,
      /** Its holder now. */
      name: z.string().nullable(),
      alias: z.string().nullable(),
      dead: z.boolean(),
      locId: id.nullable(),
      moves: z.number().int(),
      moveLimit: z.number().int().nullable(),
      itemLimit: z.number().int().nullable(),
      modChatId: id.nullable(),
    }),
  ),
  rooms: z.array(z.object({ id, name: z.string().nullable() })),
  subthreads: z.array(z.object({ id, title: z.string().nullable() })),
  /** The game's moderators, who may hold items. */
  people: z.array(z.object({ id, name: z.string() })),
});
export type PhysicsSetup = z.infer<typeof PhysicsSetup>;
