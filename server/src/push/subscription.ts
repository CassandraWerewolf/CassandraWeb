// The guard on a browser's Web Push subscription (plan "Web Push
// notifications", Safety). The jobs service will POST to the subscription's
// address, so a forged one could aim our server at anything (server-side
// request forgery). Only https addresses on the browsers' own push services
// are taken, with keys of the exact sizes RFC 8291 needs; push_subscription_add
// checks the sizes again in SQL.

/** The push services' hosts: exact names, or `.suffix` for any host under it. */
export const PUSH_HOSTS: readonly string[] = [
  'fcm.googleapis.com', // Chrome, Edge (and other Chromium browsers), Android
  'updates.push.services.mozilla.com', // Firefox
  '.push.apple.com', // Safari, iPhone and iPad Home Screen apps (web.push.apple.com)
  '.notify.windows.com', // Edge's older Windows push service (WNS)
];

/** The longest endpoint taken, in characters. */
export const ENDPOINT_MAX = 1000;

/** The browser's public key (P-256, uncompressed): 65 bytes. */
export const P256DH_BYTES = 65;

/** The browser's auth secret: 16 bytes. */
export const AUTH_BYTES = 16;

/** A checked subscription: the address and keys exactly as stored. */
export interface CheckedSubscription {
  endpoint: string;
  /** base64url without padding, 87 characters. */
  p256dh: string;
  /** base64url without padding, 22 characters. */
  auth: string;
}

/**
 * Is this host one of the push services?
 * @param host - a URL's hostname, lower case
 */
export function pushHostAllowed(host: string): boolean {
  return PUSH_HOSTS.some((h) => (h.startsWith('.') ? host.endsWith(h) && host.length > h.length : host === h));
}

/**
 * Is `endpoint` an address we may send to: https, a push service's host,
 * the default port, no user name or password, at most 1,000 characters?
 * @param endpoint - the subscription's endpoint, as the browser gave it
 */
export function pushEndpointAllowed(endpoint: string): boolean {
  if (endpoint.length > ENDPOINT_MAX || /\s/.test(endpoint)) return false;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    url.href === endpoint &&
    pushHostAllowed(url.hostname)
  );
}

/**
 * A key in base64url (padding and standard base64 letters accepted), as
 * stored: base64url without padding; or null unless it decodes to exactly
 * `bytes` bytes.
 * @param value - the key as the browser sent it
 * @param bytes - the size it must decode to
 */
export function pushKey(value: string, bytes: number): string | null {
  const plain = value.replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  if (!/^[A-Za-z0-9_-]+$/.test(plain)) return null;
  const decoded = Buffer.from(plain, 'base64url');
  if (decoded.length !== bytes || decoded.toString('base64url') !== plain) return null;
  return plain;
}

/**
 * The subscription, checked, or null when the address isn't a push
 * service's or a key has the wrong size.
 * @param endpoint - the browser's endpoint
 * @param keys - its p256dh and auth keys
 * @example
 * checkSubscription('https://fcm.googleapis.com/fcm/send/abc…', { p256dh: 'BN…', auth: 'k3…' })
 */
export function checkSubscription(endpoint: string, keys: { p256dh: string; auth: string }): CheckedSubscription | null {
  if (!pushEndpointAllowed(endpoint)) return null;
  const p256dh = pushKey(keys.p256dh, P256DH_BYTES);
  const auth = pushKey(keys.auth, AUTH_BYTES);
  if (!p256dh || !auth) return null;
  // An uncompressed P-256 point starts with 0x04.
  if (Buffer.from(p256dh, 'base64url')[0] !== 0x04) return null;
  return { endpoint, p256dh, auth };
}

/**
 * A device label fit to show: control characters removed, spaces squeezed,
 * at most 100 characters; null when nothing is left.
 * @param label - the label the browser sent, or undefined
 */
export function cleanLabel(label: string | undefined): string | null {
  if (label === undefined) return null;
  // eslint-disable-next-line no-control-regex
  const text = label.replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 100);
  return text === '' ? null : text;
}
