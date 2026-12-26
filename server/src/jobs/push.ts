// The Web Push sender (plan "Web Push notifications", part B; rebuild
// migration 42): its own loop in the jobs service, every 15 seconds
// (src/jobs/service.ts PUSH_EVERY_MS).
//
// Each round:
//   1. Tests players asked for (push_tests_due): "Notifications are on for
//      this device."
//   2. Chat messages at least 2 minutes old, after the sender's saved place
//      in the live events (push_events_due): for each, push_message_targets
//      picks the devices by the chat's own read rules and the device's
//      switches, records them and moves the place past it in one
//      transaction, so a restart neither repeats nor skips one.
//   3. Deadline reminders: an hour before dusk and dawn of each running game
//      (src/games/deadlines.ts), once per player, game, day and phase
//      (push_reminder_targets).
//
// What a notification says is the game only (Todd, 2026-12-25): never the
// room's name, who posted or the words. Each carries a tag (the room, the
// thread or the game), so a newer one replaces an older one on the screen,
// and the same Topic header at the push service. Time to live: an hour for
// messages, until the deadline for reminders.
//
// Answers: 404 or 410 deletes the device (the browser dropped it); 429 backs
// off from that push service (what falls in the pause is dropped, not
// queued: a late notification is worse than none); any other failure counts,
// and push_failed deletes the device after 5 in a row. Sent one at a time.
// The log names subscription ids only: an endpoint works like a password,
// and the private key is never printed.

import type { PushPayload } from 'cassy-shared/api';
import { z } from 'zod';
import { callProc } from '../db/callProc.ts';
import { gameDeadline, type DeadlineTimes, type DuskDays } from '../games/deadlines.ts';

/** The sender's row in Job_cursors. */
export const PUSH_CURSOR = 'push';

/** A message notification's time to live at the push service, in seconds. */
export const MESSAGE_TTL_S = 3600;

/** A test notification's time to live, in seconds. */
export const TEST_TTL_S = 300;

/** How long before a deadline the reminder goes, in seconds. */
export const REMINDER_LEAD_S = 3600;

/** A 429 with no Retry-After pauses that push service this long, in seconds. */
export const BACKOFF_DEFAULT_S = 60;

/** The longest pause a 429 can ask for, in seconds. */
export const BACKOFF_MAX_S = 3600;

/** The VAPID subject: who runs this server, for the push services (no e-mail address). */
export const VAPID_SUBJECT = 'https://cassandrawerewolf.com';

/** The words of the test notification. */
export const TEST_TEXT = 'Notifications are on for this device.';

/** A device to send to, as the push procedures return it. */
export interface PushTarget {
  /** Push_subscriptions.id: the only thing about a device that is logged. */
  id: number;
  userId: number;
  endpoint: string;
  p256dh: string;
  auth: string;
  app: 'desktop' | 'mobile';
}

/** How one notification is to be delivered. */
export interface PushOptions {
  /** Seconds the push service keeps it for a device that is offline. */
  ttl: number;
  /** Replaces an undelivered older one with the same topic (url-safe, at most 32 characters). */
  topic: string;
}

/** What a push service answered. */
export type PushResult =
  | { ok: true }
  | {
      ok: false;
      /** The HTTP status, or null: no answer (network, timeout). */
      status: number | null;
      /** Seconds from a 429's Retry-After, or null. */
      retryAfter: number | null;
    };

/** Sends one encrypted, signed notification. The real one is {@link webPushTransport}; tests give a fake. */
export type PushTransport = (target: PushTarget, payload: string, options: PushOptions) => Promise<PushResult>;

/** The VAPID keys (base64url) and subject the sender signs with. */
export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}

/** What a sender round needs. */
export interface PushDeps {
  transport: PushTransport;
  log: (line: string) => void;
  /** For tests: the clock. */
  now?: () => Temporal.Instant;
}

/** One round's counts. */
export interface PushRoundResult {
  sent: number;
  /** Devices deleted (gone, or failing too long). */
  deleted: number;
  /** Failed sends that weren't a 404, 410 or 429. */
  failed: number;
  /** Dropped while a push service asked us to wait (429). */
  held: number;
  /** Chat messages looked at. */
  messages: number;
  /** Reminders sent (devices). */
  reminders: number;
}

/**
 * The real transport: the web-push package (RFC 8291 encryption, RFC 8292
 * VAPID signing), with our keys passed on each call (nothing global).
 * @param vapid - the keys and subject
 * @returns a transport; it never throws, every failure is a result
 */
export function webPushTransport(vapid: VapidKeys): PushTransport {
  let lib: Promise<typeof import('web-push')> | null = null;
  return async (target, payload, options) => {
    lib ??= import('web-push');
    const webpush = await lib;
    try {
      await webpush.sendNotification(
        { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
        payload,
        { vapidDetails: vapid, TTL: options.ttl, topic: options.topic, urgency: 'normal', timeout: 10_000 },
      );
      return { ok: true };
    } catch (err) {
      // Only the status: a WebPushError carries the endpoint, which is never logged.
      const e = err as { statusCode?: unknown; headers?: Record<string, unknown> };
      const status = typeof e.statusCode === 'number' ? e.statusCode : null;
      const retry = Number(e.headers?.['retry-after']);
      return { ok: false, status, retryAfter: Number.isFinite(retry) && retry > 0 ? retry : null };
    }
  };
}

/** The columns every target row shares: the subscription's id, owner, endpoint, keys and app. */
const Target = z.object({
  id: z.coerce.number(),
  user_id: z.coerce.number(),
  endpoint: z.string(),
  p256dh: z.string(),
  auth: z.string(),
  app: z.enum(['desktop', 'mobile']),
});

/** A push_message_targets row. */
const MessageTarget = Target.extend({
  notice: z.enum(['mention', 'thread', 'message']),
  game_id: z.coerce.number(),
  game_title: z.string(),
  thread_id: z.coerce.number().nullable(),
  room_id: z.coerce.number(),
  root_id: z.coerce.number().nullable(),
});
/** A device to tell about a chat message, and why. */
export type MessageTarget = z.output<typeof MessageTarget>;

/** A push_reminder_targets row. */
const ReminderTarget = Target.extend({
  game_id: z.coerce.number(),
  game_title: z.string(),
  thread_id: z.coerce.number().nullable(),
});

/** A push_events_due row. */
const DueEvent = z.object({
  event_id: z.coerce.number().nullable(),
  message_id: z.coerce.number().nullable(),
  scan_to: z.coerce.number().nullable(),
});

/** A TIME column as text ('HH:MM:SS'), or null. */
const timeText = z.string().nullable();
/** The game's weekday switches (1 = the game's clock runs that day). */
const Days = z.object({
  mon: z.coerce.number(), tue: z.coerce.number(), wed: z.coerce.number(), thu: z.coerce.number(),
  fri: z.coerce.number(), sat: z.coerce.number(), sun: z.coerce.number(),
});
/** The game's deadline settings, as push_deadline_games returns them. */
const Times = {
  deadline_speed: timeText, lynch_time: timeText, na_deadline: timeText, day_length: timeText,
  night_length: timeText, automod_nextdeadline: timeText, automod_phase_change: timeText,
};
/**
 * A JSON column that may arrive as text (MariaDB returns an empty JSON_ARRAYAGG fallback as a string).
 *
 * @param shape - the shape the parsed value must have
 * @returns a schema that parses text first, then checks the shape
 */
const json = <T extends z.ZodType>(shape: T) =>
  z.union([z.string().transform((t) => JSON.parse(t) as unknown), z.unknown()]).pipe(shape);

/** A push_deadline_games row. */
const DeadlineGame = z.object({
  id: z.coerce.number(),
  title: z.string(),
  phase: z.enum(['day', 'night']),
  day: z.coerce.number(),
  ...Times,
  dusk_days: json(Days.nullable()),
  parent_times: json(z.object({ ...Times, dusk_days: json(Days.nullable()) }).nullable()),
});
/** A running game the sender watches for its deadline. */
export type DeadlineGame = z.output<typeof DeadlineGame>;

/**
 * The target as the sender uses it.
 * @param r - a parsed procedure row
 */
function target(r: z.output<typeof Target>): PushTarget {
  return { id: r.id, userId: r.user_id, endpoint: r.endpoint, p256dh: r.p256dh, auth: r.auth, app: r.app };
}

/**
 * Where a click opens: a chat room, a thread, a game or the front page, in
 * the app the device belongs to. Desktop rooms open on the game's chat page
 * (`/game/<thread>/chat/<room>`, `?thread=` opening a thread beside it); the
 * mobile app has its own chat page under /m/.
 * @param app - the device's app
 * @param place - the game's thread, and the room and thread if any
 */
export function pushPath(app: 'desktop' | 'mobile', place: { threadId?: number | null; roomId?: number; rootId?: number | null } = {}): string {
  const thread = place.rootId ? `thread=${place.rootId}` : '';
  if (app === 'mobile') {
    if (place.roomId) return `/m/chat/${place.roomId}${thread ? `?${thread}` : ''}`;
    return '/m/';
  }
  if (!place.threadId) return '/';
  if (place.roomId) return `/game/${place.threadId}/chat/${place.roomId}${thread ? `?${thread}` : ''}`;
  return `/game/${place.threadId}`;
}

/**
 * The notification for a chat message: the game only.
 * @param t - the device and why it is told
 */
export function messagePayload(t: MessageTarget): PushPayload {
  const body =
    t.notice === 'mention' ? `You were mentioned in ${t.game_title}`
    : t.notice === 'thread' ? `New thread replies in ${t.game_title}`
    : `New messages in ${t.game_title}`;
  const tag = t.root_id ? `thread-${t.root_id}` : `room-${t.room_id}`;
  return { title: 'Cassandra', body, path: pushPath(t.app, { threadId: t.thread_id, roomId: t.room_id, rootId: t.root_id }), tag };
}

/**
 * The reminder's words, the same for every living player: "Dusk in <game>
 * in 1 hour" (by day) or "Dawn in …" (by night); "in N minutes" when the
 * sender is late (after a restart).
 * @param phase - the game's phase: its deadline is dusk by day, dawn by night
 * @param title - the game's title
 * @param secondsLeft - until the deadline
 */
export function reminderText(phase: 'day' | 'night', title: string, secondsLeft: number): string {
  const minutes = Math.max(1, Math.round(secondsLeft / 60));
  const when = minutes >= 55 ? '1 hour' : minutes === 1 ? '1 minute' : `${minutes} minutes`;
  return `${phase === 'day' ? 'Dusk' : 'Dawn'} in ${title} in ${when}`;
}

/**
 * The game's deadline, from the times push_deadline_games gives.
 * @param g - the game's row
 * @param now - the time
 * @returns the deadline, or null when the game has no times
 */
export function deadlineOf(g: DeadlineGame, now: Temporal.Instant): Temporal.ZonedDateTime | null {
  const own: DeadlineTimes = { ...g, phase: g.phase };
  const parent = g.parent_times ? { times: { ...g.parent_times, phase: g.phase }, days: g.parent_times.dusk_days as DuskDays | null } : null;
  return gameDeadline(own, g.dusk_days as DuskDays | null, parent, now);
}

/**
 * Sends notifications one at a time, remembering each push service's 429
 * pause between rounds. Make one per service run.
 * @param deps - the transport and the log
 * @returns `send`, which records each answer in the database, and `held`,
 *   the push services paused now (for tests)
 */
export function pushSender(deps: PushDeps): {
  send: (t: PushTarget, payload: PushPayload, options: PushOptions, counts: PushRoundResult) => Promise<void>;
  held: Map<string, number>;
} {
  const held = new Map<string, number>(); // push service host → epoch ms it may be tried again
  const now = () => (deps.now ?? Temporal.Now.instant)().epochMilliseconds;
  const send = async (t: PushTarget, payload: PushPayload, options: PushOptions, counts: PushRoundResult) => {
    const host = new URL(t.endpoint).host;
    const until = held.get(host);
    if (until !== undefined && until > now()) {
      counts.held++;
      return;
    }
    held.delete(host);
    const r = await deps.transport(t, JSON.stringify(payload), options);
    if (r.ok) {
      counts.sent++;
      await callProc('jobs', 'push_sent', [t.id]);
      return;
    }
    if (r.status === 429) {
      const wait = Math.min(r.retryAfter ?? BACKOFF_DEFAULT_S, BACKOFF_MAX_S);
      held.set(host, now() + wait * 1000);
      counts.held++;
      deps.log(`[push] sub ${t.id}: 429, its push service paused for ${wait} s`);
      return;
    }
    const gone = r.status === 404 || r.status === 410;
    const [row] = await callProc<{ deleted: number }>('jobs', 'push_failed', [t.id, gone ? 1 : 0]);
    const deleted = Number(row?.deleted ?? 0) === 1;
    if (deleted) counts.deleted++;
    if (!gone) counts.failed++;
    deps.log(`[push] sub ${t.id}: ${r.status ?? 'no answer'}${deleted ? ', deleted' : ''}`);
  };
  return { send, held };
}

/**
 * Makes the round the jobs service runs every 15 seconds.
 * @param deps - the transport, the log and (for tests) the clock
 * @returns one round; it resolves to the round's counts
 * @throws when the database can't be reached (the service logs it and tries again next time)
 */
export function pushRound(deps: PushDeps): () => Promise<PushRoundResult> {
  const sender = pushSender(deps);
  return async () => {
    const counts: PushRoundResult = { sent: 0, deleted: 0, failed: 0, held: 0, messages: 0, reminders: 0 };
    const now = (deps.now ?? Temporal.Now.instant)();

    // 1. Tests.
    for (const raw of await callProc('jobs', 'push_tests_due')) {
      const t = target(Target.parse(raw));
      await sender.send(t, { title: 'Cassandra', body: TEST_TEXT, path: pushPath(t.app), tag: 'test' }, { ttl: TEST_TTL_S, topic: 'test' }, counts);
    }

    // 2. Chat messages, at least 2 minutes old.
    const due = (await callProc('jobs', 'push_events_due', [PUSH_CURSOR])).map((r) => DueEvent.parse(r));
    for (const e of due) {
      if (e.event_id === null || e.message_id === null) continue;
      counts.messages++;
      const rows = (await callProc('jobs', 'push_message_targets', [PUSH_CURSOR, e.event_id, e.message_id])).map((r) => MessageTarget.parse(r));
      for (const t of rows) {
        const payload = messagePayload(t);
        await sender.send(target(t), payload, { ttl: MESSAGE_TTL_S, topic: payload.tag }, counts);
      }
    }
    const scanTo = due[0]?.scan_to ?? null;
    if (scanTo !== null) await callProc('jobs', 'push_cursor_set', [PUSH_CURSOR, scanTo]);

    // 3. Deadline reminders.
    for (const raw of await callProc('jobs', 'push_deadline_games')) {
      const g = DeadlineGame.parse(raw);
      const deadline = deadlineOf(g, now);
      if (!deadline) continue;
      const left = Math.floor((deadline.epochMilliseconds - now.epochMilliseconds) / 1000);
      if (left <= 0 || left > REMINDER_LEAD_S) continue;
      const rows = (await callProc('jobs', 'push_reminder_targets', [g.id, g.day, g.phase])).map((r) => ReminderTarget.parse(r));
      for (const r of rows) {
        const t = target(r);
        const payload: PushPayload = {
          title: 'Cassandra',
          body: reminderText(g.phase, r.game_title, left),
          path: pushPath(t.app, { threadId: r.thread_id }),
          tag: `game-${g.id}`,
        };
        counts.reminders++;
        await sender.send(t, payload, { ttl: Math.max(60, left), topic: payload.tag }, counts);
      }
    }

    if (counts.sent + counts.deleted + counts.failed + counts.held > 0) {
      deps.log(`[push] ${counts.sent} sent, ${counts.held} held (429), ${counts.failed} failed, ${counts.deleted} devices deleted`);
    }
    return counts;
  };
}
