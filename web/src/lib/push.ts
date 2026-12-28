// Web Push in this browser (step 7.5 part C): the push-only service worker, the
// browser's subscription, and which of your devices "this device" is. The page
// (NotificationsPage.vue) asks the API for everything else.
//
// The worker lives at /push/sw.js with scope /push/ (an address no page uses), so it
// never touches how pages load, nor the mobile app's own worker under /m/.

/** Where the push worker is served, and the scope it claims. */
export const PUSH_WORKER = '/push/sw.js'
/** The push worker's scope: no page lives under it. */
export const PUSH_SCOPE = '/push/'
const DEVICE_KEY = 'cassy.pushDevice'

/**
 * A path a notification may open: on this site only (the worker checks the same).
 * @param path - what the worker sent
 * @returns the path, or null when it isn't one of ours
 */
export function safePushPath(path: unknown): string | null {
  if (typeof path !== 'string' || path.length > 500 || !path.startsWith('/') || path.startsWith('//') || path.includes('\\')) return null
  return path
}

/**
 * Opens the place a clicked notification names in this tab: the push worker controls
 * no page, so it brings an open tab forward and asks it by message.
 * @param open - how to open a path (the router's push)
 */
export function listenForPushClicks(open: (path: string) => unknown): void {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent) => {
    const data = e.data as { type?: unknown; path?: unknown } | null
    const path = data?.type === 'cassy-push-open' ? safePushPath(data.path) : null
    if (path) void open(path)
  })
  // Messages from a worker that doesn't control this page wait until asked for.
  navigator.serviceWorker.startMessages()
}

/** What the browser says about notifications for this site. */
export type PushPermission = 'default' | 'granted' | 'denied'

/** The browser's subscription, as the API takes it (PushSubscription.toJSON()). */
export interface BrowserSubscription {
  endpoint: string
  keys: { p256dh: string; auth: string }
}

/**
 * The calls into the browser, in one object so a test (or a mockup) can replace them.
 * Each works on this browser's push worker only.
 */
export const browserPush = {
  /** Whether this browser can get Web Push notifications at all. */
  supported(): boolean {
    return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
  },
  /** The browser's permission for notifications from this site. */
  permission(): PushPermission {
    return this.supported() ? Notification.permission : 'denied'
  },
  /** This browser's current subscription, or null: notifications are off here. */
  async current(): Promise<BrowserSubscription | null> {
    if (!this.supported()) return null
    const reg = await navigator.serviceWorker.getRegistration(PUSH_SCOPE)
    const sub = await reg?.pushManager.getSubscription()
    return sub ? toJson(sub) : null
  },
  /**
   * Asks for permission (the browser's own prompt, only after a click), registers the worker
   * and subscribes with the server's key.
   * @param publicKey - the server's VAPID public key (base64url)
   * @returns the subscription, or null when the person said no
   */
  async subscribe(publicKey: string): Promise<BrowserSubscription | null> {
    if ((await Notification.requestPermission()) !== 'granted') return null
    const reg = await navigator.serviceWorker.register(PUSH_WORKER, { scope: PUSH_SCOPE })
    await waitActive(reg)
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromBase64Url(publicKey) })
    return toJson(sub)
  },
  /**
   * Ends this browser's subscription (the server is told separately, by its endpoint).
   * @returns the endpoint it had, or null when there was none
   */
  async unsubscribe(): Promise<string | null> {
    if (!this.supported()) return null
    const reg = await navigator.serviceWorker.getRegistration(PUSH_SCOPE)
    const sub = await reg?.pushManager.getSubscription()
    if (!sub) return null
    await sub.unsubscribe()
    return sub.endpoint
  },
}

/**
 * The subscription in the API's shape.
 * @param sub - the browser's subscription
 */
function toJson(sub: PushSubscription): BrowserSubscription {
  const json = sub.toJSON() as { endpoint: string; keys?: { p256dh?: string; auth?: string } }
  return { endpoint: json.endpoint, keys: { p256dh: json.keys?.p256dh ?? '', auth: json.keys?.auth ?? '' } }
}

/**
 * Waits until a freshly registered worker is active (subscribing needs one).
 * @param reg - the registration
 */
async function waitActive(reg: ServiceWorkerRegistration): Promise<void> {
  if (reg.active) return
  const worker = reg.installing ?? reg.waiting
  if (!worker) return
  await new Promise<void>((resolve) => {
    worker.addEventListener('statechange', () => worker.state === 'activated' && resolve())
  })
}

/**
 * A base64url text as bytes, as `applicationServerKey` wants it.
 * @param text - base64url, with or without padding
 */
export function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4)
  const raw = atob(b64)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

/**
 * Which of a person's devices is this browser: the id the API gave when it subscribed here.
 * @param userId - who is logged in
 * @returns the device id, or null
 */
export function thisDevice(userId: number | null): number | null {
  try {
    const saved = JSON.parse(localStorage.getItem(DEVICE_KEY) ?? 'null') as { userId: number; id: number } | null
    return saved && saved.userId === userId ? saved.id : null
  } catch {
    return null
  }
}

/**
 * Remembers (or, with null, forgets) which device this browser is.
 * @param userId - who is logged in
 * @param id - the device id the API answered, or null
 */
export function rememberDevice(userId: number, id: number | null): void {
  if (id === null) localStorage.removeItem(DEVICE_KEY)
  else localStorage.setItem(DEVICE_KEY, JSON.stringify({ userId, id }))
}

/**
 * A name for this browser in the device list, from its own description: "Chrome on Mac".
 * @param ua - the browser's user agent text
 * @returns the label
 */
export function deviceLabel(ua: string): string {
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'A browser'
  const os = /iPhone|iPad/.test(ua) ? 'iPhone' : /Android/.test(ua) ? 'Android' : /Mac OS X|Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : ''
  return os ? `${browser} on ${os}` : browser
}
