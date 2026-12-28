// The API's settings, from the environment (server/.env in development, the
// stack's environment and secrets in production). Checked once at start-up:
// a missing or bad setting stops the API with a list of what to fix. Values,
// passwords above all, are never printed.
//
//   CASSY_API_HOST            address to listen on (127.0.0.1; 0.0.0.0 in a container)
//   CASSY_API_PORT            port (3100)
//   CASSY_LOG_LEVEL           fatal, error, warn, info (default), debug, trace or silent
//   CASSY_TRUST_PROXY         unset: the socket's address is the visitor's; else the tunnel
//                             network's ranges (e.g. 10.250.0.0/24), whose CF-Connecting-IP
//                             header is believed (src/web/net.ts)
//   CASSY_ALLOWED_HOSTS       the site names answered for, comma-separated (default
//                             cassandrawerewolf.com); * for any (development, tests)
//   CASSY_WEB_DIST            optional: the desktop site's build (web/dist) to serve
//   CASSY_MOBILE_DIST         optional: the mobile app's build (mobile/dist), served at /m/
//   CASSY_WEB_ASSETS_DIR      optional: the shared web_assets folder, so copies of
//                             different versions serve each other's files (src/web/assets.ts)
//   CASSY_DB_HOST / CASSY_DB_PORT (127.0.0.1 / 3306) or CASSY_DB_SOCKET
//   CASSY_DB_NAME             (werewolf)
//   CASSY_DB_PASSWORD_GUEST, _PLAYER, _STAFF, _ADMIN
//                             the database accounts' passwords (rebuild migration 19);
//                             or CASSY_DB_PASSWORD_<ACCOUNT>_FILE: a file holding it
//   CASSY_COOKIE_KEY          optional: 32 bytes as base64, the key of the "Remember BGG
//                             password" cookie; or CASSY_COOKIE_KEY_FILE. Missing or not
//                             32 bytes: that feature is off, with a warning at start-up
//   CASSY_BGG_USER_AGENT      the User-Agent BGG's Cloudflare rule lets through (or
//                             CASSY_BGG_USER_AGENT_FILE); agreed with BGG's admins, kept
//                             out of the repo like a password. Required (src/bgg/client.ts)
//   BGG_API_TOKEN             optional: BGG's XML API token (or BGG_API_TOKEN_FILE), for
//                             refreshing avatars; missing: a refresh reports an error
//   CASSY_AVATAR_DIR          the avatars folder (/var/lib/cassy-avatars, the avatars volume)
//   CASSY_DB_PASSWORD_LIVE    optional: cassy_live's password (or _FILE), for the live
//                             stream (GET /api/live); missing: the stream answers 503
//   CASSY_VALKEY_URL          optional: the Valkey doorbell (redis://host:port); missing: each
//                             API copy finds new events by its 2-second poll alone
//   CASSY_VALKEY_USER         its ACL user (api)
//   CASSY_VALKEY_PASSWORD     its password (or CASSY_VALKEY_PASSWORD_FILE)
//   CASSY_VAPID_PUBLIC_KEY    optional: Web Push's VAPID public key (base64url, 65 bytes), sent
//                             to browsers by GET /api/push/key; missing: that answers null and
//                             the apps offer no notifications. Its private key belongs to the
//                             jobs service alone (src/jobs/cli.ts)
//   CASSY_AUTOMOD             on: new automod games may be started (the jobs service
//                             reads the same switch to run them); anything else: refused
//   CASSY_PHYSICS             on: a moderator's "Process now" carries out physics orders (the
//                             jobs service reads the same switch for its rounds); anything
//                             else: refused, and orders wait (Todd, 2026-12-26)
//   CASSY_BGG_WRITE           on: players may post "I signed up" and moderators may GeekMail
//                             their players, as themselves with their own BGG password (the
//                             jobs service reads the same switch for Cassandra's writes);
//                             anything else: refused, nothing sent
//   CASSY_BGG_WRITE_THREADS   optional: only these thread ids get replies (comma-separated)
//   CASSY_BGG_MAIL_TO         optional: GeekMail only to these BGG names (comma-separated)

import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { parseCookieKey } from '../auth/bggCookie.ts';
import { type BggWriteSettings, bggWriteSettingsFromEnv } from '../bgg/asUser.ts';
import { DEFAULT_AVATAR_DIR } from '../avatars/names.ts';
import { P256DH_BYTES, pushKey } from '../push/subscription.ts';
import type { DbAccount, DbConfig } from '../db/callProc.ts';
import { allowedHosts, trustedNets } from '../web/net.ts';
import type { SiteOptions } from '../web/site.ts';

/** The accounts the API uses; cassy_jobs belongs to the jobs service. */
export const API_ACCOUNTS = ['guest', 'player', 'staff', 'admin'] as const satisfies readonly DbAccount[];

/** The log levels CASSY_LOG_LEVEL accepts (pino's). */
export const LOG_LEVELS = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'] as const;
/** A log level: fatal, error, warn, info, debug, trace or silent. */
export type LogLevel = (typeof LOG_LEVELS)[number];

/** The API's checked settings, as {@link loadConfig} returns them. */
export interface ApiConfig {
  /** The address to listen on (CASSY_API_HOST). */
  host: string;
  /** The port to listen on (CASSY_API_PORT, default 3100). */
  port: number;
  /** How much the request log says. */
  logLevel: LogLevel;
  /** false, or the tunnel network's ranges whose CF-Connecting-IP header is believed. */
  trustProxy: false | string;
  /** The site names answered for, or null for any. */
  allowedHosts: string[] | null;
  /** The site's files and pages, or null when no build is configured (development uses Vite). */
  site: SiteOptions | null;
  /** How to reach the database, and each account's password. */
  db: DbConfig;
  /** The "Remember BGG password" key, or null: that feature is off. */
  bggCookieKey: Buffer | null;
  /** BGG's XML API token, or null: avatar refreshes report an error. */
  bggToken: string | null;
  /** The User-Agent BGG's Cloudflare rule lets through (CASSY_BGG_USER_AGENT); never logged. */
  bggUserAgent: string;
  /** The avatars folder. */
  avatarDir: string;
  /** Read the Discord count for the footer badge (CASSY_DISCORD_WIDGET=off turns it off: tests, no network). */
  discordWidget: boolean;
  /** The live stream is on (cassy_live's password is set). */
  live: boolean;
  /** The Valkey doorbell, or null: the poll alone. */
  valkey: ValkeyConfig | null;
  /** Web Push's VAPID public key (base64url), or null: GET /api/push/key answers null. */
  vapidPublicKey: string | null;
  /** Automod is switched on (CASSY_AUTOMOD=on): new automod games may be started. */
  automod: boolean;
  /** Physics is switched on (CASSY_PHYSICS=on): "Process now" carries out physics orders. */
  physics: boolean;
  /** Writing to BGG as yourself (CASSY_BGG_WRITE=on, limited by CASSY_BGG_WRITE_THREADS and CASSY_BGG_MAIL_TO). */
  bggWrite: BggWriteSettings;
}

/** How to reach the Valkey doorbell (CASSY_VALKEY_URL, _USER, _PASSWORD). */
export interface ValkeyConfig {
  /** redis://host:port (or rediss://). */
  url: string;
  /** Its ACL user ('api' or 'jobs'). */
  user: string;
  password: string;
}

/** Thrown by {@link loadConfig} when settings are missing or bad: `problems` lists each, never a value. */
export class ConfigError extends Error {
  /**
   * @param problems - one sentence per setting to fix
   */
  constructor(readonly problems: string[]) {
    super(`The API's settings have ${problems.length} problem(s):\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'ConfigError';
  }
}

/** A port number, 1-65535. */
const port = z.coerce.number().int().min(1).max(65535);

/**
 * Reads and checks the API's settings from the environment.
 *
 * @param env - The environment to read (process.env by default; tests pass their own).
 * @returns The settings; secrets given as `_FILE` are read from their files.
 * @throws ConfigError listing every problem at once.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const problems: string[] = [];

  const apiPort = port.safeParse(env.CASSY_API_PORT ?? 3100);
  if (!apiPort.success) problems.push('CASSY_API_PORT must be a port number (1-65535)');
  const dbPort = port.safeParse(env.CASSY_DB_PORT ?? 3306);
  if (!dbPort.success) problems.push('CASSY_DB_PORT must be a port number (1-65535)');
  const logLevel = z.enum(LOG_LEVELS).safeParse(env.CASSY_LOG_LEVEL ?? 'info');
  if (!logLevel.success) problems.push(`CASSY_LOG_LEVEL must be one of ${LOG_LEVELS.join(', ')}`);

  const passwords: Partial<Record<DbAccount, string>> = {};
  for (const account of API_ACCOUNTS) {
    const name = `CASSY_DB_PASSWORD_${account.toUpperCase()}`;
    const file = env[`${name}_FILE`];
    let value = env[name];
    if (file) {
      try {
        value = readFileSync(file, 'utf8').replace(/\r?\n$/, '');
      } catch {
        problems.push(`${name}_FILE names a file that can't be read`);
        continue;
      }
    }
    if (!value) problems.push(`${name} (or ${name}_FILE) is missing or empty`);
    else passwords[account] = value;
  }
  const livePassword = secret(env, 'CASSY_DB_PASSWORD_LIVE', problems);
  if (livePassword) passwords.live = livePassword;

  let valkey: ValkeyConfig | null = null;
  if (env.CASSY_VALKEY_URL) {
    const url = z.url({ protocol: /^rediss?$/ }).safeParse(env.CASSY_VALKEY_URL);
    const valkeyPassword = secret(env, 'CASSY_VALKEY_PASSWORD', problems);
    if (!url.success) problems.push('CASSY_VALKEY_URL must look like redis://host:port');
    else if (!valkeyPassword) problems.push('CASSY_VALKEY_URL is set but CASSY_VALKEY_PASSWORD (or _FILE) is missing');
    else valkey = { url: url.data, user: env.CASSY_VALKEY_USER || 'api', password: valkeyPassword };
  }

  let cookieKeyText = env.CASSY_COOKIE_KEY;
  if (env.CASSY_COOKIE_KEY_FILE) {
    try {
      cookieKeyText = readFileSync(env.CASSY_COOKIE_KEY_FILE, 'utf8');
    } catch {
      problems.push("CASSY_COOKIE_KEY_FILE names a file that can't be read");
    }
  }

  const bggUserAgent = bggUserAgentSetting(env, problems);
  let bggToken = env.BGG_API_TOKEN?.trim() || null;
  if (env.BGG_API_TOKEN_FILE) {
    try {
      bggToken = readFileSync(env.BGG_API_TOKEN_FILE, 'utf8').trim() || null;
    } catch {
      problems.push("BGG_API_TOKEN_FILE names a file that can't be read");
    }
  }

  const bggWrite = bggWriteSettingsFromEnv(env);
  if ('problem' in bggWrite) problems.push(bggWrite.problem);

  let vapidPublicKey: string | null = null;
  if (env.CASSY_VAPID_PUBLIC_KEY) {
    vapidPublicKey = pushKey(env.CASSY_VAPID_PUBLIC_KEY.trim(), P256DH_BYTES);
    if (!vapidPublicKey) problems.push('CASSY_VAPID_PUBLIC_KEY must be a VAPID public key (65 bytes, base64url)');
  }

  try {
    trustedNets(env.CASSY_TRUST_PROXY);
  } catch {
    problems.push('CASSY_TRUST_PROXY must be address ranges like 10.250.0.0/24, separated by commas');
  }
  const absolute = (name: string): string | null => {
    const value = env[name]?.trim();
    if (!value) return null;
    if (!value.startsWith('/')) problems.push(`${name} must be an absolute path`);
    return value;
  };
  const webDist = absolute('CASSY_WEB_DIST');
  const mobileDist = absolute('CASSY_MOBILE_DIST');
  const sharedAssets = absolute('CASSY_WEB_ASSETS_DIR');

  if (problems.length > 0) throw new ConfigError(problems);

  const avatarDir = env.CASSY_AVATAR_DIR || DEFAULT_AVATAR_DIR;
  const db: DbConfig = { database: env.CASSY_DB_NAME || 'werewolf', passwords };
  if (env.CASSY_DB_SOCKET) db.socketPath = env.CASSY_DB_SOCKET;
  else {
    db.host = env.CASSY_DB_HOST || '127.0.0.1';
    db.port = dbPort.data ?? 3306;
  }
  return {
    host: env.CASSY_API_HOST || '127.0.0.1',
    port: apiPort.data ?? 3100,
    logLevel: logLevel.data ?? 'info',
    trustProxy: env.CASSY_TRUST_PROXY ? env.CASSY_TRUST_PROXY : false,
    allowedHosts: allowedHosts(env.CASSY_ALLOWED_HOSTS),
    site: webDist || mobileDist ? { webDist, mobileDist, avatarDir, sharedAssets } : null,
    db,
    bggCookieKey: parseCookieKey(cookieKeyText),
    bggToken,
    bggUserAgent: bggUserAgent ?? '',
    avatarDir,
    discordWidget: env.CASSY_DISCORD_WIDGET !== 'off',
    live: livePassword !== null,
    valkey,
    vapidPublicKey,
    automod: env.CASSY_AUTOMOD === 'on',
    physics: env.CASSY_PHYSICS === 'on',
    bggWrite: 'problem' in bggWrite ? { on: false, threads: null, mailTo: null } : bggWrite,
  };
}

/**
 * An optional secret: NAME, or NAME_FILE (a file holding it); null when neither is set.
 * @param env - the environment
 * @param name - the setting's name, without _FILE
 * @param problems - where an unreadable file is reported
 */
export function secret(env: NodeJS.ProcessEnv, name: string, problems: string[]): string | null {
  const file = env[`${name}_FILE`];
  if (file) {
    try {
      return readFileSync(file, 'utf8').replace(/\r?\n$/, '') || null;
    } catch {
      problems.push(`${name}_FILE names a file that can't be read`);
      return null;
    }
  }
  return env[name] || null;
}

/**
 * Reads CASSY_BGG_USER_AGENT (or _FILE): the User-Agent BGG's Cloudflare rule lets through.
 * Used by the API and the jobs service; the value is never printed.
 *
 * @param env - the environment to read
 * @param problems - each problem is added here, without the value
 * @returns the value, or null when it is missing or not 1-200 printable characters
 */
export function bggUserAgentSetting(env: NodeJS.ProcessEnv, problems: string[]): string | null {
  const value = secret(env, 'CASSY_BGG_USER_AGENT', problems)?.trim();
  if (!value) {
    problems.push("CASSY_BGG_USER_AGENT (or CASSY_BGG_USER_AGENT_FILE) is missing: BGG's Cloudflare rule lets only the agreed User-Agent through");
    return null;
  }
  if (!/^[\x20-\x7e]{1,200}$/.test(value)) {
    problems.push('CASSY_BGG_USER_AGENT must be 1-200 printable characters (no line breaks)');
    return null;
  }
  return value;
}
