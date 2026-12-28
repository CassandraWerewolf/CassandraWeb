// Physics setup (step 5.7): the moderators' tools for a game's world. Each
// change is one procedure (sql/procedures/physics/); who may make it and when
// is decided there (physics_setup_lock: the game's moderators, while it is in
// Sign-up or In Progress). Node cleans descriptions, comments and travel text
// on the way in and out, and checks an imported file's shape and size before
// the database sees it.

import type {
  ExitInput,
  ImportResult,
  ItemInput,
  LocationInput,
  PhysicsDocument,
  PhysicsSetup,
  SeatPhysicsInput,
  TemplateInput,
} from 'cassy-shared/api';
import {
  PhysicsDocument as DocumentShape,
  type PhysicsSchedule as ScheduleShape,
  type PhysicsSettings as SettingsShape,
} from 'cassy-shared/api';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { callProc } from '../db/callProc.ts';
import { storedDateTime } from '../games/deadlines.ts';
import { cleanedText } from '../players/pages.ts';
import { PermissionDenied } from '../permissions.ts';

type Ok = { ok: true };
const OK: Ok = { ok: true };

/**
 * The logged-in user's id.
 * @throws PermissionDenied when logged out.
 */
function requireUser(auth: RequestAuth): number {
  if (!auth.user) throw new PermissionDenied('Log in to see this.');
  return auth.user.id;
}

/** A JSON column (text, or already parsed by the driver) checked against `shape`. */
const json = <S extends z.ZodType>(shape: S) =>
  z.union([z.string().transform((text) => JSON.parse(text) as unknown), z.unknown()]).pipe(shape);
/** JSON_OBJECT writes a comparison as 1 or 0. */
const bool = z.union([z.boolean(), z.number()]).transform((v) => v === true || v === 1);
const NewIdRow = z.object({ id: z.coerce.number() });

/** Cleaned HTML, or null; a field that isn't given stays out. */
function cleanFields<T extends Record<string, unknown>>(input: T, fields: readonly string[]): T {
  const out: Record<string, unknown> = { ...input };
  for (const f of fields) {
    if (f in out) out[f] = typeof out[f] === 'string' ? cleanedText(out[f]) : null;
  }
  return out as T;
}

const SetupRow = z.object({
  settings: json(
    z.object({
      moveLimit: z.number().nullable(),
      itemLimit: z.number().nullable(),
      resetMoves: z.enum(['none', 'dawn', 'dusk']),
      byAlias: bool,
      open: bool,
    }),
  ),
  schedule: json(
    z.array(
      z.object({
        type: z.enum(['item', 'movement']),
        frequency: z.enum(['7daily', '5daily', 'hourly', '2hourly', '30mins', '15mins', 'immediate']),
        minute: z.number(),
        hour: z.number().nullable(),
        lastRun: z.string().nullable(),
      }),
    ),
  ),
  locations: json(z.array(z.record(z.string(), z.unknown()))),
  exits: json(z.array(z.record(z.string(), z.unknown()))),
  templates: json(z.array(z.record(z.string(), z.unknown()))),
  items: json(z.array(z.record(z.string(), z.unknown()))),
  seats: json(z.array(z.record(z.string(), z.unknown()))),
  rooms: json(z.array(z.record(z.string(), z.unknown()))),
  subthreads: json(z.array(z.record(z.string(), z.unknown()))),
  people: json(z.array(z.record(z.string(), z.unknown()))),
});

/** Database time ("YYYY-MM-DD HH:MM:SS", the game clock) as UTC ISO. */
function utc(value: string | null): string | null {
  return storedDateTime(value)?.toInstant().toString() ?? null;
}

/** The whole setup (the game's editors, any time). */
export async function physicsSetup(auth: RequestAuth, gameId: number): Promise<PhysicsSetup> {
  const rows = await callProc(auth.account, 'physics_setup_view', [requireUser(auth), gameId]);
  const r = SetupRow.parse(rows[0]);
  const text = (v: unknown) => cleanedText(typeof v === 'string' ? v : null);
  return {
    settings: r.settings,
    schedule: r.schedule.map((s) => ({ ...s, lastRun: utc(s.lastRun) })),
    locations: r.locations.map((l) => ({ ...l, description: text(l.description), comment: text(l.comment) })),
    exits: r.exits.map((e) => ({ ...e, travelText: text(e.travelText), comment: text(e.comment) })),
    templates: r.templates.map((t) => ({ ...t, description: text(t.description) })),
    items: r.items.map((i) => ({ ...i, description: text(i.description) })),
    seats: r.seats.map((s) => ({ ...s, dead: s.dead === true || s.dead === 1 })),
    rooms: r.rooms,
    subthreads: r.subthreads,
    people: r.people,
  } as PhysicsSetup;
}

/** Changes the move and item limits and when moves reset (physics_settings_set). */
export async function setPhysicsSettings(auth: RequestAuth, gameId: number, s: z.output<typeof SettingsShape>): Promise<Ok> {
  await callProc(auth.account, 'physics_settings_set', [requireUser(auth), gameId, s.moveLimit, s.itemLimit, s.resetMoves]);
  return OK;
}

/** Changes when item and move orders are processed (physics_schedule_set). */
export async function setPhysicsSchedule(auth: RequestAuth, gameId: number, s: z.output<typeof ScheduleShape>): Promise<Ok> {
  const run = (r: typeof s.items) => (r ? [r.frequency, r.minute, r.hour] : [null, null, null]);
  await callProc(auth.account, 'physics_schedule_set', [requireUser(auth), gameId, ...run(s.items), ...run(s.movement)]);
  return OK;
}

/**
 * Adds (recordId null) or changes one physics record through its save procedure.
 * @returns The record's id.
 */
async function save(auth: RequestAuth, proc: string, gameId: number, recordId: number | null, data: unknown): Promise<{ id: number }> {
  const rows = await callProc(auth.account, proc, [requireUser(auth), gameId, recordId, JSON.stringify(data)]);
  return NewIdRow.parse(rows[0]);
}

/** Deletes one physics record through its delete procedure. */
async function remove(auth: RequestAuth, proc: string, gameId: number, recordId: number): Promise<Ok> {
  await callProc(auth.account, proc, [requireUser(auth), gameId, recordId]);
  return OK;
}

/** Adds (locId null) or changes a location (physics_location_save); description and comment are cleaned. */
export const saveLocation = (auth: RequestAuth, gameId: number, locId: number | null, l: LocationInput) =>
  save(auth, 'physics_location_save', gameId, locId, cleanFields(l, ['description', 'comment']));
/** Deletes a location (physics_location_delete). */
export const deleteLocation = (auth: RequestAuth, gameId: number, locId: number) => remove(auth, 'physics_location_delete', gameId, locId);

/** Adds (exitId null) or changes an exit (physics_exit_save); travel text and comment are cleaned. */
export const saveExit = (auth: RequestAuth, gameId: number, exitId: number | null, e: ExitInput) =>
  save(auth, 'physics_exit_save', gameId, exitId, cleanFields(e, ['travelText', 'comment']));
/** Deletes an exit (physics_exit_delete). */
export const deleteExit = (auth: RequestAuth, gameId: number, exitId: number) => remove(auth, 'physics_exit_delete', gameId, exitId);

/**
 * Makes an exit to every location from every other (physics_exits_all).
 * @returns How many exits were made.
 */
export async function makeAllExits(auth: RequestAuth, gameId: number): Promise<{ created: number }> {
  const rows = await callProc(auth.account, 'physics_exits_all', [requireUser(auth), gameId]);
  return { created: z.object({ created: z.coerce.number() }).parse(rows[0]).created };
}

/** Adds (tplId null) or changes an item template (physics_template_save); the description is cleaned. */
export const saveTemplate = (auth: RequestAuth, gameId: number, tplId: number | null, t: TemplateInput) =>
  save(auth, 'physics_template_save', gameId, tplId, cleanFields(t, ['description']));
/** Deletes an item template and its items (physics_template_delete). */
export const deleteTemplate = (auth: RequestAuth, gameId: number, tplId: number) => remove(auth, 'physics_template_delete', gameId, tplId);

/** Adds (itemId null) or changes an item (physics_item_save); the description is cleaned. */
export const saveItem = (auth: RequestAuth, gameId: number, itemId: number | null, i: ItemInput) =>
  save(auth, 'physics_item_save', gameId, itemId, cleanFields(i, ['description']));
/** Deletes an item (physics_item_delete). */
export const deleteItem = (auth: RequestAuth, gameId: number, itemId: number) => remove(auth, 'physics_item_delete', gameId, itemId);

/** Changes where a seat stands, its moves used and its limits (physics_seat_set). */
export async function setSeatPhysics(auth: RequestAuth, gameId: number, seatId: number, s: SeatPhysicsInput): Promise<Ok> {
  await callProc(auth.account, 'physics_seat_set', [requireUser(auth), gameId, seatId, JSON.stringify(s)]);
  return OK;
}

/** The setup as a JSON document (the game's editors). */
export async function exportPhysics(auth: RequestAuth, gameId: number): Promise<z.output<typeof DocumentShape>> {
  const rows = await callProc(auth.account, 'physics_export', [requireUser(auth), gameId]);
  const doc = json(z.unknown()).parse(z.object({ document: z.unknown() }).parse(rows[0]).document);
  const parsed = DocumentShape.parse(doc);
  const text = (v: string | null) => cleanedText(v);
  return {
    ...parsed,
    templates: parsed.templates.map((t) => ({ ...t, description: text(t.description) })),
    locations: parsed.locations.map((l) => ({ ...l, description: text(l.description), comment: text(l.comment) })),
    exits: parsed.exits.map((e) => ({ ...e, travelText: text(e.travelText), comment: text(e.comment) })),
    items: parsed.items.map((i) => ({ ...i, description: text(i.description) })),
  };
}

const ImportRow = z.object({
  rooms: z.coerce.number(),
  templates: z.coerce.number(),
  locations: z.coerce.number(),
  exits: z.coerce.number(),
  items: z.coerce.number(),
});

/** Add a checked document's world to the game (descriptions cleaned again: a file is typed by anyone). */
export async function importPhysics(auth: RequestAuth, gameId: number, doc: z.output<typeof DocumentShape>): Promise<ImportResult> {
  const text = (v: string | null) => cleanedText(v);
  const clean: PhysicsDocument = {
    ...doc,
    templates: doc.templates.map((t) => ({ ...t, description: text(t.description) })),
    locations: doc.locations.map((l) => ({ ...l, description: text(l.description), comment: text(l.comment) })),
    exits: doc.exits.map((e) => ({ ...e, travelText: text(e.travelText), comment: text(e.comment) })),
    items: doc.items.map((i) => ({ ...i, description: text(i.description) })),
  };
  const rows = await callProc(auth.account, 'physics_import', [requireUser(auth), gameId, JSON.stringify(clean)]);
  return ImportRow.parse(rows[0]);
}

/** Copy another game's world: export it as you (you must edit that game too), then import it here. */
export async function copyPhysics(auth: RequestAuth, gameId: number, fromGame: number): Promise<ImportResult> {
  return importPhysics(auth, gameId, await exportPhysics(auth, fromGame));
}

