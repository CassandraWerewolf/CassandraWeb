// Physics setup (src/api/physics.ts has the list and the rules).
import { z } from 'zod';
import { Created } from '../api/chatSetup.ts';
import { NewId } from '../api/moderation.ts';
import {
  ImportResult,
  PhysicsDocument,
  PhysicsSetup,
  type ExitInput,
  type ItemInput,
  type LocationInput,
  type PhysicsSchedule,
  type PhysicsSettings,
  type SeatPhysicsInput,
  type TemplateInput,
} from '../api/physics.ts';
import { apiCall } from './http.ts';

const Ok = z.object({ ok: z.literal(true) });
const base = (game: number) => `games/${game}/physics`;

/** The whole setup (the game's editors). */
export const physicsSetup = (game: number) => apiCall('GET', base(game), undefined, PhysicsSetup);
export const setPhysicsSettings = (game: number, s: PhysicsSettings) => apiCall('PUT', `${base(game)}/settings`, s, Ok);
export const setPhysicsSchedule = (game: number, s: PhysicsSchedule) => apiCall('PUT', `${base(game)}/schedule`, s, Ok);

export const addLocation = (game: number, l: LocationInput) => apiCall('POST', `${base(game)}/locations`, l, NewId);
export const setLocation = (game: number, loc: number, l: LocationInput) => apiCall('PUT', `${base(game)}/locations/${loc}`, l, NewId);
export const deleteLocation = (game: number, loc: number) => apiCall('DELETE', `${base(game)}/locations/${loc}`, undefined, Ok);

export const addExit = (game: number, e: ExitInput) => apiCall('POST', `${base(game)}/exits`, e, NewId);
/** An exit to every location from every other (named after where it leads); pressing it again adds only the missing ones. */
export const makeAllExits = (game: number) => apiCall('POST', `${base(game)}/exits/all`, {}, Created);
export const setExit = (game: number, exit: number, e: ExitInput) => apiCall('PUT', `${base(game)}/exits/${exit}`, e, NewId);
export const deleteExit = (game: number, exit: number) => apiCall('DELETE', `${base(game)}/exits/${exit}`, undefined, Ok);

export const addTemplate = (game: number, t: TemplateInput) => apiCall('POST', `${base(game)}/templates`, t, NewId);
export const setTemplate = (game: number, tpl: number, t: TemplateInput) => apiCall('PUT', `${base(game)}/templates/${tpl}`, t, NewId);
export const deleteTemplate = (game: number, tpl: number) => apiCall('DELETE', `${base(game)}/templates/${tpl}`, undefined, Ok);

export const addItem = (game: number, i: ItemInput) => apiCall('POST', `${base(game)}/items`, i, NewId);
export const setItem = (game: number, item: number, i: ItemInput) => apiCall('PUT', `${base(game)}/items/${item}`, i, NewId);
export const deleteItem = (game: number, item: number) => apiCall('DELETE', `${base(game)}/items/${item}`, undefined, Ok);

export const setSeatPhysics = (game: number, seat: number, s: SeatPhysicsInput) => apiCall('PUT', `${base(game)}/seats/${seat}`, s, Ok);

/** The setup as a JSON file's contents. */
export const exportPhysics = (game: number) => apiCall('GET', `${base(game)}/export`, undefined, PhysicsDocument);
export const importPhysics = (game: number, doc: PhysicsDocument) => apiCall('POST', `${base(game)}/import`, doc, ImportResult);
/** Copy the world of another game you can edit. */
export const copyPhysics = (game: number, fromGame: number) => apiCall('POST', `${base(game)}/copy`, { fromGame }, ImportResult);
