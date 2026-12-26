// The one BGG HTTP client (inventory: werewolf/php/avatar.php avatar_http_get;
// later the collector and BGG actions in phase 6). Every request sends the
// User-Agent BGG's Cloudflare rule allows, exactly; the XML API also needs
// the BGG_API_TOKEN bearer. HTTPS only, no redirects followed, a time limit,
// and reading stops past a size limit.
//
// BGG's User-Agent works like a password (BGG's admins let it past their
// Cloudflare rule), so it isn't in the repo: it comes from the setting
// CASSY_BGG_USER_AGENT (or _FILE), set once at start-up (setBggUserAgent).
// Without it, nothing is sent to BGG. Every other site gets SITE_USER_AGENT.

/** The User-Agent for every site but BGG (Discord, Pwned Passwords, outside images): public, not on BGG's allow list. */
export const SITE_USER_AGENT = 'Cassandra/1.0 (+https://cassandrawerewolf.com)';

let bggAgent: string | null = null;

/**
 * Sets the User-Agent BGG's Cloudflare rule allows, once at start-up (from CASSY_BGG_USER_AGENT).
 * @param value - the agreed value, never logged
 */
export function setBggUserAgent(value: string | null): void {
  bggAgent = value;
}

/**
 * The User-Agent BGG's Cloudflare rule allows.
 * @returns the value set at start-up, or null when none was (then nothing is sent to BGG)
 */
export function bggUserAgent(): string | null {
  return bggAgent;
}
/** How long a BGG request may take, in ms. */
export const BGG_TIMEOUT_MS = 15_000;
/** BGG avatars are a few KB and XML answers small: refuse anything huge. */
export const BGG_MAX_BYTES = 2_000_000;

/** Options for a GET from BGG. */
export interface BggGetOptions {
  /** The XML API's bearer token (BGG_API_TOKEN). */
  bearer?: string | null;
  /** Stop reading past this many bytes (default {@link BGG_MAX_BYTES}). */
  maxBytes?: number;
  /** Give up after this many ms (default {@link BGG_TIMEOUT_MS}). */
  timeoutMs?: number;
  /** For tests: the fetch to use. */
  fetch?: typeof fetch;
  /** Another User-Agent, for a site that isn't BGG (default: BGG's, {@link bggUserAgent}). */
  userAgent?: string;
}

/** GETs a URL from BGG: the body of a 200 answer, or null on any failure (never throws). */
export async function bggGet(url: string, options: BggGetOptions = {}): Promise<Uint8Array | null> {
  const answer = await bggFetch(url, options);
  return answer?.status === 200 ? answer.body : null;
}

/**
 * GETs a URL from BGG: the status, and the body of a 200 answer (else null);
 * null when BGG couldn't be reached, didn't answer in time or sent too much
 * (never throws). For callers that tell "not there" (404) from "BGG is down".
 */
export async function bggFetch(url: string, options: BggGetOptions = {}): Promise<{ status: number; body: Uint8Array | null } | null> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  const maxBytes = options.maxBytes ?? BGG_MAX_BYTES;
  const agent = options.userAgent ?? bggAgent;
  if (!agent) return null;
  const headers: Record<string, string> = { 'User-Agent': agent };
  if (options.bearer) headers.Authorization = `Bearer ${options.bearer}`;
  try {
    const response = await (options.fetch ?? fetch)(parsed, {
      headers,
      redirect: 'manual',
      signal: AbortSignal.timeout(options.timeoutMs ?? BGG_TIMEOUT_MS),
    });
    if (response.status !== 200 || !response.body) {
      await response.body?.cancel();
      return { status: response.status, body: null };
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    const reader = response.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return null;
      }
      chunks.push(value);
    }
    const body = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) {
      body.set(chunk, at);
      at += chunk.byteLength;
    }
    return { status: 200, body };
  } catch {
    return null;
  }
}
