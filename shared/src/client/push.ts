// Web Push notifications: the calls the Notifications pages use (step 7.5
// desktop, phase 8 mobile). src/api/push.ts has the rules and shapes.
import { z } from 'zod';
import {
  PushDevice,
  PushKey,
  PushSettings,
  PushTestAsked,
  type PushApp,
  type PushKinds,
} from '../api/push.ts';
import { apiCall } from './http.ts';

/**
 * The server's VAPID public key, for `pushManager.subscribe({ applicationServerKey })`.
 * @returns `{ publicKey: null }` while Web Push is off on the server.
 */
export const getPushKey = () => apiCall('GET', 'push/key', undefined, PushKey);

/**
 * Add this browser's subscription to your devices (or take it over from
 * whoever used this browser before). Call it on every start: it is safe to repeat.
 * @param subscription - the browser's `PushSubscription.toJSON()` (endpoint and keys)
 * @param app - 'desktop' or 'mobile'
 * @param label - a name for the device list, such as "Chrome on Mac"
 * @returns the device; keep its id as "this device"
 */
export const addPushDevice = (
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  app: PushApp,
  label?: string,
) => apiCall('POST', 'me/push/subscriptions', { endpoint: subscription.endpoint, keys: subscription.keys, app, ...(label ? { label } : {}) }, PushDevice);

/** Your devices, newest first. */
export const getPushDevices = () => apiCall('GET', 'me/push/subscriptions', undefined, z.array(PushDevice));

/**
 * Set one device's switches; they also become your choices for the next new device.
 * @param id - the device
 * @param kinds - all four switches
 */
export const setPushDevice = (id: number, kinds: PushKinds) => apiCall('PUT', `me/push/subscriptions/${id}`, { kinds }, PushDevice);

/**
 * Gives one of your devices your own name ("Work phone").
 * @param id - the device's id
 * @param label - the name: 1 to 100 characters, without < or >
 */
export const renamePushDevice = (id: number, label: string) => apiCall('PUT', `me/push/subscriptions/${id}/label`, { label }, PushDevice);

/**
 * Remove one of your devices from the list.
 * @param id - the device
 */
export const removePushDevice = (id: number) => apiCall('DELETE', `me/push/subscriptions/${id}`, undefined, null);

/**
 * This device stops getting notifications (call it before `subscription.unsubscribe()`, and when logging out).
 * @param endpoint - this browser's subscription endpoint
 */
export const forgetPushDevice = (endpoint: string) => apiCall('DELETE', 'me/push/subscriptions', { endpoint }, null);

/** Your choices for new devices, and your muted games. */
export const getPushSettings = () => apiCall('GET', 'me/push/settings', undefined, PushSettings);

/**
 * Set the switches your next new device starts with (your devices keep their own).
 * @param kinds - all four switches
 */
export const savePushSettings = (kinds: PushKinds) => apiCall('PUT', 'me/push/settings', { kinds }, PushSettings);

/**
 * Mute or unmute a game on every device.
 * @param gameId - the game (its id, not its thread)
 * @param muted - true: mute; false: unmute
 */
export const setPushMute = (gameId: number, muted: boolean) =>
  apiCall(muted ? 'PUT' : 'DELETE', `me/push/mutes/${gameId}`, undefined, PushSettings);

/**
 * Ask for a test notification ("Notifications are on for this device."), at most one a minute.
 * @param id - one device; left out: all yours
 * @returns how many devices will get it, within 15 seconds
 */
export const testPush = (id?: number) => apiCall('POST', 'me/push/test', id === undefined ? {} : { id }, PushTestAsked);
