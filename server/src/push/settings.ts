// Web Push, the API's side (plan "Web Push notifications", part A; rebuild
// migration 42): your devices, their switches, your choices for new devices,
// muted games and the test notification. The rules are in SQL
// (sql/procedures/push/): only your own devices, at most 10, a test a
// minute. The endpoint is checked here (src/push/subscription.ts) before it
// reaches the database, and never leaves it again.

import type { PushDevice, PushKinds, PushSettings, PushSubscriptionAdd, PushTestAsked } from 'cassy-shared/api';
import { z } from 'zod';
import type { RequestAuth } from '../api/session.ts';
import { BadRequest } from '../api/shapes.ts';
import { callProc } from '../db/callProc.ts';
import { storedDateTime } from '../games/deadlines.ts';
import { PermissionDenied } from '../permissions.ts';
import { checkSubscription, cleanLabel } from './subscription.ts';

/** The 400 message for a subscription that isn't a push service's. */
export const BAD_SUBSCRIPTION = "That isn't a browser's push subscription Cassandra can use.";

/**
 * Database time (Central) as UTC ISO.
 * @param value - 'YYYY-MM-DD HH:MM:SS' as the procedures give it
 */
function utc(value: string): string {
  return storedDateTime(value)?.toInstant().toString() ?? value;
}

/**
 * The logged-in user's id.
 *
 * @param auth - the request's login
 * @returns the user id
 * @throws PermissionDenied when nobody is logged in (routes require a login, so only a bug gets here)
 */
function userId(auth: RequestAuth): number {
  if (!auth.user) throw new PermissionDenied('Log in first.');
  return auth.user.id;
}

/** A tinyint(1) switch column (0 or 1, maybe as text) as a boolean. */
const flag = z.coerce.number().transform((n) => n === 1);

/** A push_subscription_row row. */
const DeviceRow = z.object({
  id: z.coerce.number(),
  app: z.enum(['desktop', 'mobile']),
  label: z.string().nullable(),
  messages: flag,
  mentions_threads: flag,
  dusk: flag,
  dawn: flag,
  created_at: z.string(),
  last_ok_at: z.string().nullable(),
});

/** A push_settings_get row. */
const SettingsRow = z.object({
  messages: flag,
  mentions_threads: flag,
  dusk: flag,
  dawn: flag,
  updated_at: z.string().nullable(),
  mutes: z.union([z.string().transform((t) => JSON.parse(t) as unknown), z.unknown()]).pipe(
    z.array(z.object({ id: z.coerce.number(), title: z.string(), thread_id: z.coerce.number().nullable() })),
  ),
});

/**
 * A device row as the API sends it.
 * @param raw - one row of push_subscription_row
 */
function device(raw: unknown): PushDevice {
  const r = DeviceRow.parse(raw);
  return {
    id: r.id,
    app: r.app,
    label: r.label,
    kinds: { messages: r.messages, mentionsThreads: r.mentions_threads, dusk: r.dusk, dawn: r.dawn },
    createdAt: utc(r.created_at),
    lastOkAt: r.last_ok_at === null ? null : utc(r.last_ok_at),
  };
}

/**
 * Your settings row as the API sends it.
 * @param raw - push_settings_get's row
 */
function settings(raw: unknown): PushSettings {
  const r = SettingsRow.parse(raw);
  return {
    kinds: { messages: r.messages, mentionsThreads: r.mentions_threads, dusk: r.dusk, dawn: r.dawn },
    updatedAt: r.updated_at === null ? null : utc(r.updated_at),
    mutedGames: r.mutes.map((g) => ({ id: g.id, title: g.title, threadId: g.thread_id })),
  };
}

/**
 * The four switches as the procedures take them (1 or 0, in their order).
 * @param k - the switches
 */
function kindParams(k: PushKinds): number[] {
  return [k.messages ? 1 : 0, k.mentionsThreads ? 1 : 0, k.dusk ? 1 : 0, k.dawn ? 1 : 0];
}

/**
 * Add this browser to your devices, or take it over from its last user.
 * @param auth - the request's login
 * @param sub - the browser's subscription, app and label
 * @returns the device (with its id: "this device")
 * @throws BadRequest when the address isn't a push service's or a key has the wrong size
 */
export async function addDevice(auth: RequestAuth, sub: PushSubscriptionAdd): Promise<PushDevice> {
  const checked = checkSubscription(sub.endpoint, sub.keys);
  if (!checked) throw new BadRequest(BAD_SUBSCRIPTION);
  const [row] = await callProc(auth.account, 'push_subscription_add', [
    userId(auth), checked.endpoint, checked.p256dh, checked.auth, sub.app, cleanLabel(sub.label),
  ]);
  return device(row);
}

/**
 * Your devices, newest first.
 * @param auth - the request's login
 */
export async function listDevices(auth: RequestAuth): Promise<PushDevice[]> {
  return (await callProc(auth.account, 'push_subscriptions_list', [userId(auth)])).map(device);
}

/**
 * Set one of your devices' switches (and your choices for the next new device).
 * @param auth - the request's login
 * @param id - the device
 * @param kinds - the switches
 * @throws ProcRefusal not_allowed (404) when it isn't yours
 */
export async function setDevice(auth: RequestAuth, id: number, kinds: PushKinds): Promise<PushDevice> {
  const [row] = await callProc(auth.account, 'push_subscription_set', [userId(auth), id, ...kindParams(kinds)]);
  return device(row);
}

/**
 * Give one of your devices your own name.
 * @param auth - the request's login
 * @param id - the device
 * @param label - the name, already trimmed and checked (the procedure checks it again)
 * @returns the device
 * @throws ProcRefusal not_allowed (404) when it isn't yours, bad_label (400)
 */
export async function renameDevice(auth: RequestAuth, id: number, label: string): Promise<PushDevice> {
  const [row] = await callProc(auth.account, 'push_subscription_rename', [userId(auth), id, label]);
  return device(row);
}

/**
 * Remove one of your devices by its id.
 * @param auth - the request's login
 * @param id - the device
 * @throws ProcRefusal not_allowed (404) when it isn't yours
 */
export async function removeDevice(auth: RequestAuth, id: number): Promise<void> {
  await callProc(auth.account, 'push_subscription_delete', [userId(auth), id, null]);
}

/**
 * "This device stops": remove your device with this endpoint, if there is one.
 * @param auth - the request's login
 * @param endpoint - the browser's endpoint (from the request body)
 */
export async function forgetDevice(auth: RequestAuth, endpoint: string): Promise<void> {
  await callProc(auth.account, 'push_subscription_delete', [userId(auth), null, endpoint]);
}

/**
 * Your choices for new devices and your muted games.
 * @param auth - the request's login
 */
export async function getSettings(auth: RequestAuth): Promise<PushSettings> {
  const [row] = await callProc(auth.account, 'push_settings_get', [userId(auth)]);
  return settings(row);
}

/**
 * Set the switches your next new device starts with.
 * @param auth - the request's login
 * @param kinds - the switches
 */
export async function saveSettings(auth: RequestAuth, kinds: PushKinds): Promise<PushSettings> {
  const [row] = await callProc(auth.account, 'push_settings_set', [userId(auth), ...kindParams(kinds)]);
  return settings(row);
}

/**
 * Mute or unmute a game on every device.
 * @param auth - the request's login
 * @param gameId - the game
 * @param muted - true: mute
 * @throws ProcRefusal game_not_found (404)
 */
export async function setMute(auth: RequestAuth, gameId: number, muted: boolean): Promise<PushSettings> {
  const [row] = await callProc(auth.account, 'push_mute_set', [userId(auth), gameId, muted ? 1 : 0]);
  return settings(row);
}

/**
 * Ask the jobs service for a test notification on one device, or all yours.
 * @param auth - the request's login
 * @param id - the device, or undefined: all
 * @throws ProcRefusal not_allowed, push_no_device or push_test_wait
 */
export async function askTest(auth: RequestAuth, id: number | undefined): Promise<PushTestAsked> {
  const [row] = await callProc<{ devices: number }>(auth.account, 'push_test_ask', [userId(auth), id ?? null]);
  return { devices: Number(row?.devices ?? 0) };
}
