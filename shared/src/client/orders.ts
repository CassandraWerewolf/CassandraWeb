// The game order endpoints (src/api/orders.ts has the list and the rules).
import { z } from 'zod';
import {
  OrderForm,
  OrderLockRequest,
  OrderLogEntry,
  OrderPosted,
  OrderRequest,
  OrderSetupAnswer,
  OrderSetupRequest,
  PastOrder,
  SeatOrderSetup,
} from '../api/orders.ts';
import { apiCall } from './http.ts';

/** Your order form in a game: actions, targets, rooms and today's orders. */
export const orderForm = (game: number) => apiCall('GET', `games/${game}/orders`, undefined, OrderForm);

export const orderHistory = (game: number) => apiCall('GET', `games/${game}/orders/history`, undefined, z.array(PastOrder));

/** Gives (or cancels) an order and posts it to the chosen rooms. */
export const orderSubmit = (game: number, order: OrderRequest) =>
  apiCall('POST', `games/${game}/orders`, OrderRequest.parse(order), OrderPosted);

export const orderSetLock = (game: number, locked: boolean) =>
  apiCall('PUT', `games/${game}/orders/lock`, { locked }, OrderLockRequest);

/** Every order in a game (one day, or all): the game's editors. */
export const orderLog = (game: number, day?: number) =>
  apiCall('GET', `games/${game}/orders/log${day === undefined ? '' : `?day=${day}`}`, undefined, z.array(OrderLogEntry));

export const orderSetup = (game: number) => apiCall('GET', `games/${game}/orders/setup`, undefined, z.array(SeatOrderSetup));

export const orderSetupSave = (game: number, setup: OrderSetupRequest) =>
  apiCall('PUT', `games/${game}/orders/setup`, OrderSetupRequest.parse(setup), OrderSetupAnswer);
