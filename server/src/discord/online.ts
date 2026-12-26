// The footer's Discord badge (Todd, 2026-12-25): how many of the Cassandra Discord
// server's members are online, read by the server from Discord's public widget, so
// browsers never contact Discord and the page policy allows only our own images.
// The old footer showed an img.shields.io badge that read the same number.
//
// Only `presence_count` is kept: the widget also lists online members' names, which
// we never read or pass on. One read every 10 minutes per API copy (a failed read
// is tried again after a minute); requests in between get the kept number, and
// requests that arrive during a read share it.

import { SITE_USER_AGENT } from '../bgg/client.ts';

/** The Cassandra Discord server (the old footer's badge used the same id). */
export const DISCORD_GUILD_ID = '143256979564003328';
/** The Cassandra Discord server's public widget. */
export const DISCORD_WIDGET_URL = `https://discord.com/api/guilds/${DISCORD_GUILD_ID}/widget.json`;
/** How long a count is kept before Discord is asked again, in ms. */
export const DISCORD_FRESH_MS = 10 * 60_000;
/** How soon a failed read is tried again, in ms. */
export const DISCORD_RETRY_MS = 60_000;
/** How long a read may take, in ms. */
export const DISCORD_TIMEOUT_MS = 5_000;
/** The widget for a server our size is a few KB. */
export const DISCORD_MAX_BYTES = 200_000;

/** How many members are online, or null when Discord hasn't said. */
export type DiscordOnline = () => Promise<number | null>;

/** Stand-ins for tests: the fetch and the clock. */
export interface DiscordOptions {
  fetch?: typeof fetch;
  now?: () => number;
}

/** Reads the count from Discord once; null on any failure (never throws). */
export async function readDiscordOnline(fetchFn: typeof fetch = fetch): Promise<number | null> {
  try {
    const res = await fetchFn(DISCORD_WIDGET_URL, {
      redirect: 'error',
      signal: AbortSignal.timeout(DISCORD_TIMEOUT_MS),
      headers: { Accept: 'application/json', 'User-Agent': SITE_USER_AGENT },
    });
    if (res.status !== 200) return null;
    const text = await res.text();
    if (text.length > DISCORD_MAX_BYTES) return null;
    const count = (JSON.parse(text) as { presence_count?: unknown }).presence_count;
    return typeof count === 'number' && Number.isInteger(count) && count >= 0 && count < 1_000_000 ? count : null;
  } catch {
    return null;
  }
}

/** The count with its 10-minute keeping; a failed read keeps the last good number. */
export function discordOnline(options: DiscordOptions = {}): DiscordOnline {
  const now = options.now ?? Date.now;
  let count: number | null = null;
  let nextRead = 0;
  let reading: Promise<number | null> | null = null;
  return async () => {
    if (now() < nextRead) return count;
    reading ??= readDiscordOnline(options.fetch).then((fresh) => {
      if (fresh !== null) count = fresh;
      nextRead = now() + (fresh !== null ? DISCORD_FRESH_MS : DISCORD_RETRY_MS);
      reading = null;
      return count;
    });
    return reading;
  };
}
