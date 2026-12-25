// Physics setup (step 5.7; shapes and the list: cassy-shared/api physics.ts).
// Every one needs a login; who may and when is decided in SQL. A game is
// public to anyone logged in, so "you may not" answers 403 here; a record
// that isn't this game's answers 404.

import type { FastifyInstance } from 'fastify';
import {
  Created,
  ExitInput,
  ImportResult,
  ItemInput,
  LocationInput,
  NewId,
  PHYSICS_IMPORT_MAX_BYTES,
  PhysicsCopy,
  PhysicsDocument,
  PhysicsSchedule,
  PhysicsSettings,
  PhysicsSetup,
  SeatPhysicsInput,
  TemplateInput,
} from 'cassy-shared/api';
import { z } from 'zod';
import {
  copyPhysics,
  deleteExit,
  deleteItem,
  deleteLocation,
  deleteTemplate,
  exportPhysics,
  importPhysics,
  makeAllExits,
  physicsSetup,
  saveExit,
  saveItem,
  saveLocation,
  saveTemplate,
  setPhysicsSchedule,
  setPhysicsSettings,
  setSeatPhysics,
} from '../../physics/setup.ts';
import { answer, body, idParam } from '../shapes.ts';

const tools = { config: { login: true, refusals: { not_allowed: 403 } } } as const;
/** An import may carry a whole world: a bigger body limit than the API's default. */
const importing = { ...tools, bodyLimit: PHYSICS_IMPORT_MAX_BYTES } as const;
const Ok = z.object({ ok: z.literal(true) });

const LOCATION = 'Send any of name (up to 60 characters), description, comment, room (a room id, "new" or null), subgame (a sub-thread id or null), visibility (None, Search, Full) and lock (Off, On, Secure).';
const EXIT = 'Send any of name (up to 100 characters), travelText, comment, key (an item template id or null) and links ([{from, to}] location ids, one per from).';
const ITEM_FIELDS = 'name (up to 100 characters), description, visibility (obvious, hide, conceal, invis), mobility (fixed, heavy, mobile, nonphys), room (a room id or null), roomAlias (up to 50) and roomColor (#rrggbb or null)';
const DOCUMENT = 'Send a physics file: format "cassandra-physics", version 1, and its parts (at most 1 MB).';

/**
 * Registers the physics setup endpoints (settings, schedule, locations, exits, templates, items, seats, export, import and copy).
 * @param api - The Fastify app; routes are registered under /api.
 */
export function physicsRoutes(api: FastifyInstance): void {
  const base = '/games/:id/physics';
  const game = (req: Parameters<typeof idParam>[0]) => idParam(req, 'id');
  const rec = (req: Parameters<typeof idParam>[0], name: string) => idParam(req, name);

  api.get(base, tools, async (req) => answer(PhysicsSetup, await physicsSetup(req.auth, game(req))));

  api.put(`${base}/settings`, tools, async (req) => {
    const s = body(req, PhysicsSettings, 'Send moveLimit and itemLimit (0 to 255 or null) and resetMoves (none, dawn, dusk).');
    return answer(Ok, await setPhysicsSettings(req.auth, game(req), s));
  });

  api.put(`${base}/schedule`, tools, async (req) => {
    const s = body(req, PhysicsSchedule, 'Send items and movement: each null, or {frequency, minute (0-59), hour (0-23, daily runs only)}.');
    return answer(Ok, await setPhysicsSchedule(req.auth, game(req), s));
  });

  api.post(`${base}/locations`, tools, async (req) =>
    answer(NewId, await saveLocation(req.auth, game(req), null, body(req, LocationInput, LOCATION))),
  );
  api.put(`${base}/locations/:loc`, tools, async (req) =>
    answer(NewId, await saveLocation(req.auth, game(req), rec(req, 'loc'), body(req, LocationInput, LOCATION))),
  );
  api.delete(`${base}/locations/:loc`, tools, async (req) => answer(Ok, await deleteLocation(req.auth, game(req), rec(req, 'loc'))));

  api.post(`${base}/exits`, tools, async (req) =>
    answer(NewId, await saveExit(req.auth, game(req), null, body(req, ExitInput, EXIT))),
  );
  api.post(`${base}/exits/all`, tools, async (req) => answer(Created, await makeAllExits(req.auth, game(req))));
  api.put(`${base}/exits/:exit`, tools, async (req) =>
    answer(NewId, await saveExit(req.auth, game(req), rec(req, 'exit'), body(req, ExitInput, EXIT))),
  );
  api.delete(`${base}/exits/:exit`, tools, async (req) => answer(Ok, await deleteExit(req.auth, game(req), rec(req, 'exit'))));

  const TEMPLATE = `Send any of ${ITEM_FIELDS}, and applyToItems.`;
  api.post(`${base}/templates`, tools, async (req) =>
    answer(NewId, await saveTemplate(req.auth, game(req), null, body(req, TemplateInput, TEMPLATE))),
  );
  api.put(`${base}/templates/:tpl`, tools, async (req) =>
    answer(NewId, await saveTemplate(req.auth, game(req), rec(req, 'tpl'), body(req, TemplateInput, TEMPLATE))),
  );
  api.delete(`${base}/templates/:tpl`, tools, async (req) => answer(Ok, await deleteTemplate(req.auth, game(req), rec(req, 'tpl'))));

  const ITEM = `Send any of ${ITEM_FIELDS}, template (an id or null) and owner ({seat}, {user}, {location} or null).`;
  api.post(`${base}/items`, tools, async (req) =>
    answer(NewId, await saveItem(req.auth, game(req), null, body(req, ItemInput, ITEM))),
  );
  api.put(`${base}/items/:item`, tools, async (req) =>
    answer(NewId, await saveItem(req.auth, game(req), rec(req, 'item'), body(req, ItemInput, ITEM))),
  );
  api.delete(`${base}/items/:item`, tools, async (req) => answer(Ok, await deleteItem(req.auth, game(req), rec(req, 'item'))));

  api.put(`${base}/seats/:seat`, tools, async (req) => {
    const s = body(req, SeatPhysicsInput, 'Send any of location (an id or null), moves, moveLimit and itemLimit (0 to 9999; limits may be null) and modChat (a room id or null).');
    return answer(Ok, await setSeatPhysics(req.auth, game(req), rec(req, 'seat'), s));
  });

  api.get(`${base}/export`, tools, async (req, reply) => {
    const doc = await exportPhysics(req.auth, game(req));
    void reply.header('Content-Disposition', `attachment; filename="physics-game-${game(req)}.json"`);
    return answer(PhysicsDocument, doc);
  });

  api.post(`${base}/import`, importing, async (req) =>
    answer(ImportResult, await importPhysics(req.auth, game(req), body(req, PhysicsDocument, DOCUMENT))),
  );

  api.post(`${base}/copy`, tools, async (req) => {
    const c = body(req, PhysicsCopy, 'Send fromGame: the id of a game whose physics you can edit.');
    return answer(ImportResult, await copyPhysics(req.auth, game(req), c.fromGame));
  });
}
