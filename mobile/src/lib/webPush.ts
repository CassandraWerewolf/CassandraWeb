// This phone's side of Web Push: whether it can get notifications, and its
// subscription at the browser's push service. The server side (the device list,
// switches and mutes) is the shared client's push calls; stores/push.ts joins the two.
//
// An iPhone gets notifications only in the Home Screen app (iOS 16.4 or later),
// never in a Safari tab, and asks permission only after a tap. Mock mode swaps in
// a fake browser (mock/server.ts) so the screen can be tried on any phone.

/**
 * What this browser can do about notifications:
 * - `ready`: it can ask, or already has permission;
 * - `denied`: the player said no; only the phone's settings can undo it;
 * - `home-screen`: an iPhone or iPad in a Safari tab; the Home Screen app can;
 * - `unsupported`: no Web Push here at all (an old browser, or an http page).
 */
export type PushSupport = 'ready' | 'denied' | 'home-screen' | 'unsupported'

/** A subscription as the server takes it (`PushSubscription.toJSON()`). */
export interface PushSubscriptionJson {
  /** The browser's address at its push service: treat it as a password. */
  endpoint: string
  /** The keys the server encrypts each notification with. */
  keys: { p256dh: string; auth: string }
}

/** The browser calls the Notifications screen needs (the real one, or the mock's). */
export interface PushBrowser {
  /** What this browser can do; see {@link PushSupport}. */
  support(): PushSupport
  /** This browser's subscription, or null when it has none. */
  current(): Promise<PushSubscriptionJson | null>
  /**
   * Asks permission (after a tap) and subscribes.
   * @param publicKey - the server's VAPID public key (base64url)
   * @returns the subscription, or null when the player said no
   */
  subscribe(publicKey: string): Promise<PushSubscriptionJson | null>
  /** Drops this browser's subscription at the push service. */
  unsubscribe(): Promise<void>
  /** A name for the device list, such as "Safari on iPhone". */
  label(): string
}

/** An iPhone or iPad (iPadOS reports itself as a Mac with a touch screen). */
const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.userAgent.includes('Mac') && navigator.maxTouchPoints > 1)
/** Opened from the Home Screen rather than in a browser tab. */
const isInstalled = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

/** base64url text to the bytes `pushManager.subscribe` wants. */
function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(base64url.length / 4) * 4, '=')
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
}

const asJson = (s: PushSubscription): PushSubscriptionJson => {
  const j = s.toJSON()
  return { endpoint: j.endpoint ?? s.endpoint, keys: { p256dh: j.keys?.p256dh ?? '', auth: j.keys?.auth ?? '' } }
}

/** The app's service worker, once it is running (null where there is none). Waits for it. */
async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  return navigator.serviceWorker.ready
}

/**
 * The app's service worker as it is now, without waiting: none if it never
 * registered (blocked, or still on its way). Logging out reads this, so it can't
 * hang on a worker that will never be ready.
 */
async function existing(): Promise<ServiceWorkerRegistration | null> {
  if (!('serviceWorker' in navigator)) return null
  return (await navigator.serviceWorker.getRegistration()) ?? null
}

/** The real browser: the service worker's pushManager and the Notification permission. */
const realBrowser: PushBrowser = {
  support() {
    const able = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
    if (isApple() && !isInstalled()) return 'home-screen'
    if (!able) return 'unsupported'
    return Notification.permission === 'denied' ? 'denied' : 'ready'
  },
  async current() {
    const sub = await (await existing())?.pushManager.getSubscription()
    return sub ? asJson(sub) : null
  },
  async subscribe(publicKey) {
    if ((await Notification.requestPermission()) !== 'granted') return null
    const reg = await registration()
    if (!reg) return null
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
    return asJson(sub)
  },
  async unsubscribe() {
    await (await (await existing())?.pushManager.getSubscription())?.unsubscribe()
  },
  label() {
    const ua = navigator.userAgent
    const browser = /CriOS|Chrome/.test(ua) ? 'Chrome' : /FxiOS|Firefox/.test(ua) ? 'Firefox' : /Safari/.test(ua) ? 'Safari' : 'Browser'
    // iPhone first: an iPhone also says "like Mac OS X" and has a touch screen, which is
    // how an iPad (that reports itself as a Mac) is recognized.
    const device = /iPhone|iPod/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (ua.includes('Mac') && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : 'this device'
    return `${browser} on ${device}`
  },
}

let browser: PushBrowser = realBrowser

/** The browser calls in use: the real ones, or the mock's. */
export const pushBrowser = (): PushBrowser => browser

/**
 * Replaces the browser calls (mock mode only).
 * @param fake - the stand-in
 */
export function usePushBrowser(fake: PushBrowser): void {
  browser = fake
}
