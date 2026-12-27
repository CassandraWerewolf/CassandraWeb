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
import {
  ItemOrdersResult,
  MoveOrderResult,
  PhysicsMe,
  PhysicsOrders,
  PhysicsRunResult,
  type ItemOrdersInput,
  type PhysicsRunInput,
} from '../api/physicsOrders.ts';
import { apiCall } from './http.ts';

const Ok = z.object({ ok: z.literal(true) });
/** The physics path of a game. */
const base = (game: number) => `games/${game}/physics`;

/** The whole setup (the game's editors). */
export const physicsSetup = (game: number) => apiCall('GET', base(game), undefined, PhysicsSetup);
/** Changes the move and item limits and when moves reset (PUT …/physics/settings). */
export const setPhysicsSettings = (game: number, s: PhysicsSettings) => apiCall('PUT', `${base(game)}/settings`, s, Ok);
/** Changes when item and move orders are processed (PUT …/physics/schedule). */
export const setPhysicsSchedule = (game: number, s: PhysicsSchedule) => apiCall('PUT', `${base(game)}/schedule`, s, Ok);

/** Adds a location (POST …/physics/locations); answers its id. */
export const addLocation = (game: number, l: LocationInput) => apiCall('POST', `${base(game)}/locations`, l, NewId);
/** Changes a location (PUT …/physics/locations/:loc). */
export const setLocation = (game: number, loc: number, l: LocationInput) => apiCall('PUT', `${base(game)}/locations/${loc}`, l, NewId);
/** Deletes a location (DELETE …/physics/locations/:loc). */
export const deleteLocation = (game: number, loc: number) => apiCall('DELETE', `${base(game)}/locations/${loc}`, undefined, Ok);

/** Adds an exit (POST …/physics/exits); answers its id. */
export const addExit = (game: number, e: ExitInput) => apiCall('POST', `${base(game)}/exits`, e, NewId);
/** An exit to every location from every other (named after where it leads); pressing it again adds only the missing ones. */
export const makeAllExits = (game: number) => apiCall('POST', `${base(game)}/exits/all`, {}, Created);
/** Changes an exit (PUT …/physics/exits/:exit). */
export const setExit = (game: number, exit: number, e: ExitInput) => apiCall('PUT', `${base(game)}/exits/${exit}`, e, NewId);
/** Deletes an exit (DELETE …/physics/exits/:exit). */
export const deleteExit = (game: number, exit: number) => apiCall('DELETE', `${base(game)}/exits/${exit}`, undefined, Ok);

/** Adds an item template (POST …/physics/templates); answers its id. */
export const addTemplate = (game: number, t: TemplateInput) => apiCall('POST', `${base(game)}/templates`, t, NewId);
/** Changes an item template (PUT …/physics/templates/:tpl). */
export const setTemplate = (game: number, tpl: number, t: TemplateInput) => apiCall('PUT', `${base(game)}/templates/${tpl}`, t, NewId);
/** Deletes an item template and its items (DELETE …/physics/templates/:tpl). */
export const deleteTemplate = (game: number, tpl: number) => apiCall('DELETE', `${base(game)}/templates/${tpl}`, undefined, Ok);

/** Adds an item (POST …/physics/items); answers its id. */
export const addItem = (game: number, i: ItemInput) => apiCall('POST', `${base(game)}/items`, i, NewId);
/** Changes an item (PUT …/physics/items/:item). */
export const setItem = (game: number, item: number, i: ItemInput) => apiCall('PUT', `${base(game)}/items/${item}`, i, NewId);
/** Deletes an item (DELETE …/physics/items/:item). */
export const deleteItem = (game: number, item: number) => apiCall('DELETE', `${base(game)}/items/${item}`, undefined, Ok);

/** Changes where a seat stands, its moves used and its limits (PUT …/physics/seats/:seat). */
export const setSeatPhysics = (game: number, seat: number, s: SeatPhysicsInput) => apiCall('PUT', `${base(game)}/seats/${seat}`, s, Ok);

/** The setup as a JSON file's contents. */
export const exportPhysics = (game: number) => apiCall('GET', `${base(game)}/export`, undefined, PhysicsDocument);
/** Imports a physics setup file into the game (POST …/physics/import); answers how many parts were made. */
export const importPhysics = (game: number, doc: PhysicsDocument) => apiCall('POST', `${base(game)}/import`, doc, ImportResult);
/** Copy the world of another game you can edit. */
export const copyPhysics = (game: number, fromGame: number) => apiCall('POST', `${base(game)}/copy`, { fromGame }, ImportResult);

/** Carries out the game's waiting item or move orders now, as a scheduled run would (POST …/physics/run; the game's editors). */
export const runPhysics = (game: number, kind: PhysicsRunInput['kind']) => apiCall('POST', `${base(game)}/run`, { kind }, PhysicsRunResult);

/** Your physics order form for your seat: where it stands, its exits, items and active orders (GET …/physics/me). */
export const physicsMe = (game: number) => apiCall('GET', `${base(game)}/me`, undefined, PhysicsMe);
/** Orders your seat through an exit, replacing its move order (POST …/physics/orders/move). */
export const physicsMove = (game: number, exit: number) => apiCall('POST', `${base(game)}/orders/move`, { exit }, MoveOrderResult);
/** Cancels your seat's move order (DELETE …/physics/orders/move). */
export const physicsMoveCancel = (game: number) => apiCall('DELETE', `${base(game)}/orders/move`, undefined, MoveOrderResult);
/** Gives item orders, one per item: pick up, pass, drop, or keep to cancel (POST …/physics/orders/items). */
export const physicsItemOrders = (game: number, orders: ItemOrdersInput['orders']) =>
  apiCall('POST', `${base(game)}/orders/items`, { orders }, ItemOrdersResult);
/** Cancels your seat's order for one item (DELETE …/physics/orders/items/:item). */
export const physicsItemCancel = (game: number, item: number) => apiCall('DELETE', `${base(game)}/orders/items/${item}`, undefined, ItemOrdersResult);
/** Every move and item order of the game, with what came of them (GET …/physics/orders; the game's editors). */
export const physicsOrderList = (game: number) => apiCall('GET', `${base(game)}/orders`, undefined, PhysicsOrders);
