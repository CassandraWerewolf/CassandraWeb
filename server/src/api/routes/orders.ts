// The game order endpoints (step 5.1; shapes and the list: cassy-shared/api
// orders.ts). Every one needs a login; the rules are in SQL, as the
// logged-in user (src/orders/rules.ts). The editors' log and setup answer
// not_allowed with 404, as anything else you may not see.

import type { FastifyInstance } from 'fastify';
import {
  OrderForm,
  OrderLockRequest,
  OrderLogEntry,
  OrderLogQuery,
  OrderPosted,
  OrderRequest,
  OrderSetupAnswer,
  OrderSetupRequest,
  PastOrder,
  SeatOrderSetup,
} from 'cassy-shared/api';
import { z } from 'zod';
import { safeHtml } from '../../html/safeHtml.ts';
import {
  orderCurrent,
  orderHistory,
  orderLog,
  orderRooms,
  orderSetLock,
  orderSetupGet,
  orderSetupSet,
  orderSubmit,
  orderTargets,
  orderView,
} from '../../orders/rules.ts';
import { answer, body, idParam, query } from '../shapes.ts';

const login = { config: { login: true } } as const;

/**
 * Registers the game order endpoints (the form, history, giving orders, the lock, and the editors' log and setup).
 * @param api - The Fastify app; routes are registered under /api.
 */
export function orderRoutes(api: FastifyInstance): void {
  api.get('/games/:id/orders', login, async (req) => {
    const game = idParam(req, 'id');
    // The view first: it refuses (no_seat) before anything else is read.
    const view = await orderView(req.auth, game);
    const [targets, rooms, today] = await Promise.all([
      orderTargets(req.auth, game),
      orderRooms(req.auth, game),
      orderCurrent(req.auth, game),
    ]);
    return answer(OrderForm, { view, targets, rooms, today });
  });

  api.get('/games/:id/orders/history', login, async (req) =>
    answer(z.array(PastOrder), await orderHistory(req.auth, idParam(req, 'id'))),
  );

  api.post('/games/:id/orders', login, async (req) => {
    const game = idParam(req, 'id');
    const order = body(
      req,
      OrderRequest,
      'Send an action, and a target or daykillVictim, a note, rooms or cancel as the action needs.',
    );
    const posted = await orderSubmit(req.auth, game, {
      action: order.action,
      targetId: order.target ?? null,
      daykill: order.daykillVictim === true,
      // Cleaned as the old form did; the procedure refuses a note over 255 characters.
      note: order.note === undefined || order.note.trim() === '' ? null : safeHtml(order.note),
      roomIds: order.rooms ?? [],
      cancel: order.cancel === true,
    });
    return answer(OrderPosted, posted);
  });

  api.put('/games/:id/orders/lock', login, async (req) => {
    const game = idParam(req, 'id');
    const lock = body(req, OrderLockRequest, 'Send locked: true or false.');
    return answer(OrderLockRequest, { locked: await orderSetLock(req.auth, game, lock.locked) });
  });

  api.get('/games/:id/orders/log', login, async (req) => {
    const game = idParam(req, 'id');
    const q = query(req, OrderLogQuery, 'day must be a number.');
    return answer(z.array(OrderLogEntry), await orderLog(req.auth, game, q.day ?? null));
  });

  api.get('/games/:id/orders/setup', login, async (req) =>
    answer(z.array(SeatOrderSetup), await orderSetupGet(req.auth, idParam(req, 'id'))),
  );

  api.put('/games/:id/orders/setup', login, async (req) => {
    const game = idParam(req, 'id');
    const setup = body(req, OrderSetupRequest, 'Send seats: each with seatId, actions, targetType, noteAllowed and groupName.');
    return answer(OrderSetupAnswer, { seats: await orderSetupSet(req.auth, game, setup.seats) });
  });
}
