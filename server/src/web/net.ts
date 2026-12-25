// Who is asking, and for which site (phase 9, plan "Serving without nginx").
//
// Production has no proxy of our own: Cloudflare's tunnel (cloudflared)
// connects straight to the API over the stack's `tunnel` network, and passes
// the visitor's address in CF-Connecting-IP. That header is believed only
// when the connection comes from the tunnel network's address range
// (CASSY_TRUST_PROXY); from anywhere else it is ignored and the socket's
// address is the visitor's, so a forged header can't dodge the login limits
// or fill Auth_attempts with someone else's address.
//
// The API also answers only for cassandrawerewolf.com (CASSY_ALLOWED_HOSTS),
// a second guard behind the tunnel's catch-all 404 rule.

import { BlockList, isIP } from 'node:net';

/** The one site name production answers for. */
export const SITE_HOST = 'cassandrawerewolf.com';

/**
 * How long an idle kept-alive connection stays open, in milliseconds.
 *
 * @remarks cloudflared keeps idle origin connections for 90 s
 *   (`keepAliveTimeout`, its default). Ours must be longer, so cloudflared always
 *   closes an idle connection first and never sends a request down one we are
 *   closing (which would show visitors a stray 502).
 */
export const KEEP_ALIVE_MS = 120_000;

/** cloudflared's own idle-connection timeout, in milliseconds (its default). */
export const CLOUDFLARED_KEEP_ALIVE_MS = 90_000;

/**
 * The address ranges whose CF-Connecting-IP header is believed.
 *
 * @param text - comma-separated CIDR ranges or single addresses (`10.250.0.0/24, fd00::/64`), or false/empty for none
 * @returns the ranges, or null when none are given (the socket address is always used)
 * @throws Error when a range is malformed
 */
export function trustedNets(text: string | false | undefined): BlockList | null {
  if (!text) return null;
  const list = new BlockList();
  let count = 0;
  for (const part of text.split(',').map((p) => p.trim()).filter(Boolean)) {
    const [address = '', bits] = part.split('/');
    const family = isIP(address);
    if (family === 0) throw new Error(`not an address range: ${part}`);
    const type = family === 4 ? 'ipv4' : 'ipv6';
    if (bits === undefined) {
      list.addAddress(address, type);
    } else {
      const prefix = Number(bits);
      if (!/^\d+$/.test(bits) || prefix > (family === 4 ? 32 : 128)) throw new Error(`not an address range: ${part}`);
      list.addSubnet(address, prefix, type);
    }
    count++;
  }
  return count > 0 ? list : null;
}

/**
 * An address without the IPv6 wrapper Node gives IPv4 peers on a dual-stack socket.
 *
 * @param address - a socket address such as `::ffff:10.250.0.3`
 * @returns the plain IPv4 address, or the address unchanged
 */
function unmapped(address: string): string {
  const m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  return m ? m[1]! : address;
}

/**
 * The visitor's address: CF-Connecting-IP when the connection comes from the tunnel network, else the socket's.
 *
 * @param socketAddress - the connection's remote address (may be IPv4-mapped IPv6)
 * @param header - the CF-Connecting-IP header's value(s), if any
 * @param trusted - the tunnel network's ranges, or null to trust no header
 * @returns the address to use for limits and logs ('' when the socket has none)
 * @example
 *   realIp('10.250.0.3', '203.0.113.9', trustedNets('10.250.0.0/24')) // '203.0.113.9'
 *   realIp('198.51.100.7', '203.0.113.9', trustedNets('10.250.0.0/24')) // '198.51.100.7'
 */
export function realIp(socketAddress: string | undefined, header: string | string[] | undefined, trusted: BlockList | null): string {
  const peer = unmapped(socketAddress ?? '');
  if (!trusted || !peer) return peer;
  const family = isIP(peer);
  if (family === 0 || !trusted.check(peer, family === 4 ? 'ipv4' : 'ipv6')) return peer;
  // One header, one address: a list or anything else means it didn't come from cloudflared as sent.
  const value = typeof header === 'string' ? header.trim() : '';
  return isIP(value) !== 0 ? unmapped(value) : peer;
}

/**
 * The site names the API answers for.
 *
 * @param text - CASSY_ALLOWED_HOSTS: comma-separated names (a port may follow a name), `*` for any; unset means {@link SITE_HOST}
 * @returns the names in lower case, or null for any host (development and tests)
 */
export function allowedHosts(text: string | undefined): string[] | null {
  if (text === undefined || text.trim() === '') return [SITE_HOST];
  const names = text.split(',').map((h) => h.trim().toLowerCase()).filter(Boolean);
  return names.includes('*') ? null : names;
}

/**
 * Is this request's Host one we answer for?
 *
 * @param host - the Host header as sent (may carry a port)
 * @param allowed - the allowed names from {@link allowedHosts}; a name with a port must match exactly
 * @returns true when the host (with or without its port) is in the list
 */
export function hostAllowed(host: string | undefined, allowed: readonly string[]): boolean {
  if (!host) return false;
  const full = host.trim().toLowerCase();
  const name = full.startsWith('[') ? full.slice(0, full.indexOf(']') + 1) : full.replace(/:\d+$/, '');
  return allowed.includes(full) || allowed.includes(name);
}
