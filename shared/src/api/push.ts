// Web Push notifications (plan "Web Push notifications", parts A and B;
// rebuild migration 42). The desktop Notifications page is step 7.5, the
// mobile one phase 8: these are the shapes both use.
//
//   GET    /api/push/key                    → PushKey (public)
//   POST   /api/me/push/subscriptions       PushSubscriptionAdd → PushDevice
//   GET    /api/me/push/subscriptions       → PushDevice[]
//   PUT    /api/me/push/subscriptions/:id   PushDeviceSet → PushDevice
//   PUT    /api/me/push/subscriptions/:id/label  PushDeviceRename → PushDevice
//   DELETE /api/me/push/subscriptions/:id   → 204
//   DELETE /api/me/push/subscriptions       PushDeviceForget → 204 ("this device stops")
//   GET    /api/me/push/settings            → PushSettings
//   PUT    /api/me/push/settings            PushSettingsSet → PushSettings
//   PUT    /api/me/push/mutes/:game         → PushSettings (mute the game)
//   DELETE /api/me/push/mutes/:game         → PushSettings (unmute it)
//   POST   /api/me/push/test                PushTestAsk → PushTestAsked (one a minute)
//
// All but the key need a login. A device is a browser's subscription; each
// keeps its own kind switches, and a new one starts with your last choices.
// The endpoint (the browser's address at its push service) works like a
// password: it is only ever sent in a request body, and never sent back.
// "This device" is the id POST answers: keep it in the browser.
import { z } from 'zod';

/** The kinds of notification, each a switch on every device. */
export const PUSH_KINDS = ['messages', 'mentionsThreads', 'dusk', 'dawn'] as const;

/** One of {@link PUSH_KINDS}. */
export type PushKind = (typeof PUSH_KINDS)[number];

/**
 * A device's switches: new messages in your rooms, mentions and replies in
 * your threads, and the reminders an hour before dusk and before dawn.
 */
export const PushKinds = z.object({
  messages: z.boolean(),
  mentionsThreads: z.boolean(),
  dusk: z.boolean(),
  dawn: z.boolean(),
});
/** The four switches of {@link PushKinds}. */
export type PushKinds = z.infer<typeof PushKinds>;

/** Which app a device belongs to: where a click on a notification opens. */
export const PushApp = z.enum(['desktop', 'mobile']);
/** 'desktop' (the site) or 'mobile' (the app under /m/). */
export type PushApp = z.infer<typeof PushApp>;

/**
 * GET /api/push/key: the server's VAPID public key (base64url), which the
 * browser needs to subscribe; null while Web Push is off on this server.
 */
export const PushKey = z.object({ publicKey: z.string().nullable() });
/** The answer of GET /api/push/key. */
export type PushKey = z.infer<typeof PushKey>;

/** The longest endpoint accepted, in characters. */
export const PUSH_ENDPOINT_MAX = 1000;

/** The longest device label kept, in characters. */
export const PUSH_LABEL_MAX = 100;

/**
 * POST /api/me/push/subscriptions: the browser's PushSubscription (its
 * toJSON(): endpoint and keys), which app it is, and a label for the device
 * list ("Chrome on Mac"). The server checks the address and the keys' sizes.
 */
export const PushSubscriptionAdd = z.object({
  endpoint: z.string().min(1).max(PUSH_ENDPOINT_MAX),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
  app: PushApp,
  label: z.string().max(PUSH_LABEL_MAX).optional(),
});
/** The body of POST /api/me/push/subscriptions. */
export type PushSubscriptionAdd = z.infer<typeof PushSubscriptionAdd>;

/** One of your devices, as the device list shows it (never its endpoint). */
export const PushDevice = z.object({
  id: z.number(),
  app: PushApp,
  label: z.string().nullable(),
  kinds: PushKinds,
  /** When it was added (UTC ISO). */
  createdAt: z.string(),
  /** The last notification its push service took (UTC ISO), or null: none yet. */
  lastOkAt: z.string().nullable(),
});
/** A device in the list. */
export type PushDevice = z.infer<typeof PushDevice>;

/** PUT /api/me/push/subscriptions/:id: the device's switches (they also become your choices for the next new device). */
export const PushDeviceSet = z.object({ kinds: PushKinds });
/** The body of PUT /api/me/push/subscriptions/:id. */
export type PushDeviceSet = z.infer<typeof PushDeviceSet>;

/** A device name may not hold these: it is plain text, never HTML. */
export const PUSH_LABEL_REFUSED = /[<>]/;
/**
 * PUT /api/me/push/subscriptions/:id/label: your own name for a device ("Work phone"),
 * trimmed, 1 to {@link PUSH_LABEL_MAX} characters, without < or > (plain text, never HTML).
 * Unlike the switches, a name doesn't carry over to your next new device.
 */
export const PushDeviceRename = z.object({
  label: z.string().trim().min(1).max(PUSH_LABEL_MAX).refine((t) => !PUSH_LABEL_REFUSED.test(t)),
});
/** The body of PUT /api/me/push/subscriptions/:id/label. */
export type PushDeviceRename = z.infer<typeof PushDeviceRename>;
/** DELETE /api/me/push/subscriptions: "this device stops", by its endpoint (in the body, never in the address). */
export const PushDeviceForget = z.object({ endpoint: z.string().min(1).max(PUSH_ENDPOINT_MAX) });
/** The body of DELETE /api/me/push/subscriptions. */
export type PushDeviceForget = z.infer<typeof PushDeviceForget>;

/** A game you muted: nothing from it, or its sub-threads, on any device. */
export const PushMutedGame = z.object({ id: z.number(), title: z.string(), threadId: z.number().nullable() });
/** A muted game. */
export type PushMutedGame = z.infer<typeof PushMutedGame>;

/** Your choices: the switches a new device starts with, and your muted games (newest first). */
export const PushSettings = z.object({
  kinds: PushKinds,
  /** When you last chose (UTC ISO); null: never, all on. */
  updatedAt: z.string().nullable(),
  mutedGames: z.array(PushMutedGame),
});
/** The answer of the settings and mute endpoints. */
export type PushSettings = z.infer<typeof PushSettings>;

/** PUT /api/me/push/settings: the switches your next new device starts with. */
export const PushSettingsSet = z.object({ kinds: PushKinds });
/** The body of PUT /api/me/push/settings. */
export type PushSettingsSet = z.infer<typeof PushSettingsSet>;

/** POST /api/me/push/test: one device (its id), or all yours when id is left out. */
export const PushTestAsk = z.object({ id: z.number().int().positive().optional() });
/** The body of POST /api/me/push/test. */
export type PushTestAsk = z.infer<typeof PushTestAsk>;

/** How many devices will get the test, within 15 seconds. */
export const PushTestAsked = z.object({ devices: z.number() });
/** The answer of POST /api/me/push/test. */
export type PushTestAsked = z.infer<typeof PushTestAsked>;

/**
 * What a notification carries (encrypted for that browser alone), for the
 * service worker: never who posted, the room's name or the message's words;
 * only the game (decision a, Todd 2026-12-25).
 */
export const PushPayload = z.object({
  /** Always "Cassandra". */
  title: z.string(),
  /** "New messages in <game>", "You were mentioned in <game>", "Dusk in <game> in 1 hour"… */
  body: z.string(),
  /** Where a click opens: a path on our own site (the worker ignores anything else). */
  path: z.string().startsWith('/'),
  /** Replaces an older notification with the same tag ("room-12", "game-34", "test"). */
  tag: z.string(),
});
/** A notification's contents. */
export type PushPayload = z.infer<typeof PushPayload>;
