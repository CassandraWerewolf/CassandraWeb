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
/** HTML text (cleaned on the way in and out), at most 65,535 characters. */
const html = z.string().max(65_535);
/** A count of moves or items, 0-9999. */
const limit = z.number().int().min(0).max(9999);
/** A color as #rrggbb. */
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'a color is # and six hex digits');

/** How much a location shows: None, Search or Full. Kept as the old site had it; it changes nothing yet. */
export const LocationVisibility = z.enum(['None', 'Search', 'Full']);
/** A location's lock: Off, On or Secure. Kept as the old site had it; it changes nothing yet. */
export const LocationLock = z.enum(['Off', 'On', 'Secure']);
/** How visible an item is: obvious, hide, conceal or invis. Only obvious and concealed items can be picked up. */
export const ItemVisibility = z.enum(['obvious', 'hide', 'conceal', 'invis']);
/** How an item moves: fixed, heavy, mobile or nonphys (not a physical thing). */
export const ItemMobility = z.enum(['fixed', 'heavy', 'mobile', 'nonphys']);
/** When each seat's moves reset: never ('none'), at dawn or at dusk. */
export const ResetMoves = z.enum(['none', 'dawn', 'dusk']);
/**
 * How often a kind of physics order is processed.
 * @see server/src/physics/schedule.ts for each frequency's slots on the game clock.
 */
export const Frequency = z.enum(['7daily', '5daily', 'hourly', '2hourly', '30mins', '15mins', 'immediate']);
/** The frequencies that run once a day, at a set hour. */
const DAILY = new Set(['7daily', '5daily']);

// ---- Requests ----

/** The body of PUT /api/games/:id/physics/settings: the move and item limits and when moves reset. */
export const PhysicsSettings = z.strictObject({
  /** Moves each seat may make until its moves reset (0-255); null: no limit. */
  moveLimit: z.number().int().min(0).max(255).nullable(),
  /** The most items each seat may hold at once (0-255); null: no limit. */
  itemLimit: z.number().int().min(0).max(255).nullable(),
  resetMoves: ResetMoves,
});
/** Physics settings, as sent. */
export type PhysicsSettings = z.input<typeof PhysicsSettings>;

/** When one kind of order is processed: the frequency, the minute, and the hour (daily runs only). */
export const ScheduleRun = z
  .strictObject({
    frequency: Frequency,
    minute: z.number().int().min(0).max(59),
    hour: z.number().int().min(0).max(23).nullable().default(null),
  })
  .refine((r) => DAILY.has(r.frequency) === (r.hour !== null), { message: 'Daily runs need an hour; the others have none.' });

/** The body of PUT /api/games/:id/physics/schedule: when item orders and move orders are processed. */
export const PhysicsSchedule = z.strictObject({
  /** Item orders; null: not processed on a schedule. */
  items: ScheduleRun.nullable(),
  /** Move orders; null: not processed on a schedule. */
  movement: ScheduleRun.nullable(),
});
/** The physics schedule, as sent. */
export type PhysicsSchedule = z.input<typeof PhysicsSchedule>;

/** The body of POST and PUT /api/games/:id/physics/locations: a location's fields; only those sent change. */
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
/** A location's fields, as sent. */
export type LocationInput = z.input<typeof LocationInput>;

/** One way through an exit: from one location to another (location ids). */
export const ExitLink = z.strictObject({ from: id, to: id });
/** One link of an exit. */
export type ExitLink = z.infer<typeof ExitLink>;

/** The body of POST and PUT /api/games/:id/physics/exits: an exit's fields; only those sent change. */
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
/** An exit's fields, as sent. */
export type ExitInput = z.input<typeof ExitInput>;

/** The fields an item template and an item share. */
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

/**
 * The body of POST and PUT /api/games/:id/physics/templates: an item template's fields; applyToItems also changes the items made from it.
 */
export const TemplateInput = z.strictObject({ ...itemFields, applyToItems: z.boolean() }).partial();
/** An item template's fields, as sent. */
export type TemplateInput = z.input<typeof TemplateInput>;

/** Who or what holds an item: a seat, a moderator (user) or a location. */
export const ItemOwner = z.union([
  z.strictObject({ seat: id }),
  z.strictObject({ user: id }),
  z.strictObject({ location: id }),
]);
/** An item's holder. */
export type ItemOwner = z.infer<typeof ItemOwner>;

/** The body of POST and PUT /api/games/:id/physics/items: an item's fields; only those sent change. */
export const ItemInput = z
  .strictObject({
    ...itemFields,
    /** Its template; on add, null or missing makes one from the item. */
    template: id.nullable(),
    /** A seat of the game, one of its moderators, a location, or null: nobody. */
    owner: ItemOwner.nullable(),
  })
  .partial();
/** An item's fields, as sent. */
export type ItemInput = z.input<typeof ItemInput>;

/** The body of PUT /api/games/:id/physics/seats/:seat: where the seat stands, its moves used and its own limits. */
export const SeatPhysicsInput = z
  .strictObject({
    /** The location the seat stands in; null: nowhere. */
    location: id.nullable(),
    /** Moves used this phase. */
    moves: limit,
    moveLimit: limit.nullable(),
    itemLimit: limit.nullable(),
    /** The room physics messages go to (the seat's mod chat). */
    modChat: id.nullable(),
  })
  .partial();
/** A seat's physics, as sent. */
export type SeatPhysicsInput = z.input<typeof SeatPhysicsInput>;

/** The body of POST /api/games/:id/physics/copy: the game to copy the whole setup from. */
export const PhysicsCopy = z.strictObject({ fromGame: id });
/** The game to copy a physics setup from. */
export type PhysicsCopy = z.input<typeof PhysicsCopy>;

// ---- The JSON file (export and import) ----

/** A key: the id in the game it came from, used only to link the parts. */
const key = z.number().int().positive();

/**
 * A physics setup as a JSON file: the export's answer and the import's body. Parts link to each other by their keys.
 */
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
/** A physics setup file, as sent. */
export type PhysicsDocument = z.input<typeof PhysicsDocument>;

/** The largest file the import takes. */
export const PHYSICS_IMPORT_MAX_BYTES = 1_048_576;

/** The answer of an import or copy: how many of each part were made. */
export const ImportResult = z.object({
  rooms: z.number().int(),
  templates: z.number().int(),
  locations: z.number().int(),
  exits: z.number().int(),
  items: z.number().int(),
});
/** How many parts an import made. */
export type ImportResult = z.infer<typeof ImportResult>;

// ---- The setup page ----

/** The answer of GET /api/games/:id/physics: the game's whole physics setup, for its setup page. */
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
  /** The game's chat rooms, to choose from. */
  rooms: z.array(z.object({ id, name: z.string().nullable() })),
  /** The game's sub-threads, to choose from. */
  subthreads: z.array(z.object({ id, title: z.string().nullable() })),
  /** The game's moderators, who may hold items. */
  people: z.array(z.object({ id, name: z.string() })),
});
/** A game's physics setup. */
export type PhysicsSetup = z.infer<typeof PhysicsSetup>;
