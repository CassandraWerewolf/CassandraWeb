// Physics orders (phase 6; shapes and the list: cassy-shared/api
// physicsOrders.ts). Every one needs a login; who may and when is decided in
// SQL (a player: their living seat in a game In Progress; the orders list
// and "run now": the game's editors).

import type { FastifyInstance } from 'fastify';
import {
  ItemOrdersInput,
  ItemOrdersResult,
  MoveOrderInput,
  MoveOrderResult,
  PhysicsMe,
  PhysicsOrders,
  PhysicsRunInput,
  PhysicsRunResult,
} from 'cassy-shared/api';
import { itemOrders, moveOrder, physicsMe, physicsOrders, runPhysicsNow } from '../../physics/orders.ts';
import { answer, body, idParam } from '../shapes.ts';

const tools = { config: { login: true, refusals: { not_allowed: 403 } } } as const;

/**
 * Registers the physics order endpoints (the player's form, move and item orders, the editors' list and "run now").
 * @param api - The Fastify app; routes are registered under /api.
 */
export function physicsOrderRoutes(api: FastifyInstance): void {
  const base = '/games/:id/physics';
  const game = (req: Parameters<typeof idParam>[0]) => idParam(req, 'id');

  api.get(`${base}/me`, tools, async (req) => answer(PhysicsMe, await physicsMe(req.auth, game(req))));

  api.post(`${base}/orders/move`, tools, async (req) => {
    const m = body(req, MoveOrderInput, 'Send exit: the id of an exit from where your seat stands.');
    return answer(MoveOrderResult, await moveOrder(req.auth, game(req), m.exit));
  });
  api.delete(`${base}/orders/move`, tools, async (req) => answer(MoveOrderResult, await moveOrder(req.auth, game(req), null)));

  api.post(`${base}/orders/items`, tools, async (req) => {
    const o = body(req, ItemOrdersInput, 'Send orders: 1 to 50 of {item, kind (pickup, pass, drop, keep), target (pass only)}.');
    return answer(ItemOrdersResult, await itemOrders(req.auth, game(req), o));
  });
  api.delete(`${base}/orders/items/:item`, tools, async (req) =>
    answer(ItemOrdersResult, await itemOrders(req.auth, game(req), { orders: [{ item: idParam(req, 'item'), kind: 'keep' }] })),
  );

  api.get(`${base}/orders`, tools, async (req) => answer(PhysicsOrders, await physicsOrders(req.auth, game(req))));

  api.post(`${base}/run`, tools, async (req) => {
    const r = body(req, PhysicsRunInput, 'Send kind: items or moves.');
    return answer(PhysicsRunResult, await runPhysicsNow(req.auth, game(req), r.kind));
  });
}
