// The Cloudflare half of the daily performance report (npm run cf-report; the
// server half is deploy/cassy-audit). It runs on Todd's Mac, not on the server.
//
// Read-only. Everything it prints is meant to be shared, so it never asks
// Cloudflare for visitors' IP addresses, email addresses or user ids: the
// queries request counts, rule names, paths, countries, networks (ASN) and
// browser names only. Flood-limit bursts are told apart by network and country,
// not by IP.
//
// Credentials, none of which it prints:
//   - traffic and security events: a read-only API token (Zone · Analytics ·
//     Read on this zone only) in the macOS Keychain, item "cassy-cf-analytics"
//     (account "cassy"). It is read into memory and sent only in the request
//     header; never on a command line, in a file or in the output. See
//     deploy/README.md, "Cloudflare report".
//   - tunnels and Access sign-ins: the `cf` command line's own login (cf login).
import { execFileSync } from 'node:child_process';

/** The zone id of cassandrawerewolf.com (not a secret). */
export const ZONE_TAG = 'f43d3ffb93953e9d1b10903af70e30ab';
/** The Keychain item that holds the read-only analytics token. */
export const KEYCHAIN_SERVICE = 'cassy-cf-analytics';
const KEYCHAIN_ACCOUNT = 'cassy';
const GRAPHQL_URL = 'https://api.cloudflare.com/client/v4/graphql';
/** The most security events one query returns (one query per day). */
export const EVENT_LIMIT = 10000;
/** The longest report, in days (security events go back about a week). */
export const MAX_DAYS = 7;
/** The most Access sign-ins one `cf` call lists. */
export const ACCESS_LIMIT = 1000;

/** One hour of traffic from the Analytics API's `httpRequests1hGroups`. */
export interface TrafficHour {
  /** The hour. */
  dimensions: { datetime: string };
  /** The hour's totals. */
  sum: {
    requests: number;
    cachedRequests: number;
    bytes: number;
    cachedBytes: number;
    threats: number;
    pageViews: number;
    responseStatusMap: { edgeResponseStatus: number; requests: number }[];
    countryMap: { clientCountryName: string; requests: number; threats: number }[];
  };
}

/** One security event from the Analytics API's `firewallEventsAdaptive`. */
export interface SecurityEvent {
  action: string;
  source: string;
  description: string | null;
  clientRequestPath: string;
  clientCountryName: string;
  /** When (UTC, ISO). */
  datetime: string;
  /** The visitor's network (autonomous system number), not their address. */
  clientAsn: string;
  /** The visitor's browser, as it names itself. */
  userAgent: string;
}

/** One tunnel as `cf tunnels list` gives it. */
export interface Tunnel {
  name: string;
  status: string;
  connections?: { colo_name?: string }[];
}

/** One Access sign-in as `cf zero-trust access logs access-requests list` gives it. */
export interface AccessRequest {
  app_domain?: string | null;
  connection?: string | null;
  allowed?: boolean | null;
}

/** A value or the reason it isn't available. */
export type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const TRAFFIC_QUERY = `
query($z: string, $a: Time, $b: Time) { viewer { zones(filter: {zoneTag: $z}) {
  httpRequests1hGroups(limit: 200, filter: {datetime_geq: $a, datetime_lt: $b},
                       orderBy: [datetime_ASC]) {
    dimensions { datetime }
    sum { requests cachedRequests bytes cachedBytes threats pageViews
          responseStatusMap { edgeResponseStatus requests }
          countryMap { clientCountryName requests threats } } } } } }`;

// Grouped security events need a paid plan; on Free the single events are
// available (about a week back) and are counted here. No clientIP, on purpose.
const EVENTS_QUERY = `
query($z: string, $a: Time, $b: Time, $n: Int) { viewer { zones(filter: {zoneTag: $z}) {
  firewallEventsAdaptive(limit: $n, filter: {datetime_geq: $a, datetime_lt: $b},
                         orderBy: [datetime_ASC]) {
    action source description clientRequestPath clientCountryName
    datetime clientAsn userAgent } } } }`;

/** Paths only scanners ask for (files and apps this site doesn't have), checked after URL-decoding. */
export const SCANNER_PATH = /\.(env|php\d?|git|vscode|aws|ssh|sql|bak|zip)\b|\/\.|wp-|wordpress|phpmyadmin|cgi-bin|xmlrpc/i;
/** A visitor's flood-limit blocks this far apart (ms) or more are separate bursts. */
export const BURST_GAP_MS = 120_000;

/**
 * Reads the analytics token from the macOS Keychain.
 * @returns The token, or null when the item (or the `security` tool) is missing.
 */
export function keychainToken(): string | null {
  try {
    const out = execFileSync('security', ['find-generic-password', '-a', KEYCHAIN_ACCOUNT, '-s', KEYCHAIN_SERVICE, '-w'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return out.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Runs one Analytics API query for the zone.
 * @param token - The read-only analytics token.
 * @param query - The GraphQL query.
 * @param variables - Its variables.
 * @returns The zone's part of the answer, or why it isn't available.
 */
async function graphql(token: string, query: string, variables: Record<string, unknown>): Promise<Result<Record<string, unknown>>> {
  let body: { data?: { viewer: { zones: Record<string, unknown>[] } }; errors?: { message?: string }[] };
  try {
    const res = await fetch(GRAPHQL_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) return { ok: false, error: `HTTP ${res.status} from the Analytics API` };
    body = (await res.json()) as typeof body;
  } catch (e) {
    return { ok: false, error: `Analytics API unreachable (${(e as Error).name})` };
  }
  if (body.errors?.length) {
    return { ok: false, error: body.errors.map((e) => String(e.message ?? '?').slice(0, 150)).join('; ') };
  }
  const zone = body.data?.viewer.zones[0];
  return zone ? { ok: true, value: zone } : { ok: false, error: 'no such zone in the answer' };
}

/**
 * Runs a read-only `cf` command and parses its JSON (cf prints a result_info line first).
 * @param args - The command's arguments.
 * @returns The parsed JSON, or why it isn't available.
 */
function cfJson<T>(args: string[]): Result<T> {
  let out: string;
  try {
    out = execFileSync('cf', args, { encoding: 'utf8', timeout: 120_000, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  } catch (e) {
    const err = e as NodeJS.ErrnoException & { stdout?: string };
    if (err.code === 'ENOENT') return { ok: false, error: 'the cf command line is not installed' };
    if (typeof err.stdout !== 'string') return { ok: false, error: `cf failed (${err.code ?? err.name})` };
    out = err.stdout;
  }
  const text = out
    .split('\n')
    .filter((l) => !l.startsWith('result_info'))
    .join('\n');
  try {
    return { ok: true, value: JSON.parse(text) as T };
  } catch {
    return { ok: false, error: 'cf gave no JSON (logged out? try: cf login)' };
  }
}

/**
 * Formats a time as the Analytics API wants it.
 * @param t - The time.
 * @returns `YYYY-MM-DDTHH:MM:SSZ`.
 */
export function utc(t: Date): string {
  return t.toISOString().slice(0, 19) + 'Z';
}

const mib = (n: number): string => `${(n / 1048576).toFixed(1)} MiB`;
const pct = (part: number, whole: number): string => (whole ? `${Math.round((100 * part) / whole)}%` : '-');
const num = (n: number, width: number): string => String(n).padStart(width);
/** Plain code-unit order, as Python's sort (not the locale's). */
const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Counts things by a key, most first (ties in first-seen order). */
class Counter<K> extends Map<K, number> {
  /**
   * Adds to a key's count.
   * @param key - The key.
   * @param n - How much to add.
   */
  add(key: K, n = 1): void {
    this.set(key, (this.get(key) ?? 0) + n);
  }

  /**
   * The keys with the highest counts.
   * @param n - How many.
   * @returns `[key, count]` pairs, highest first.
   */
  top(n: number): [K, number][] {
    return [...this.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
  }
}

/**
 * The traffic section's lines.
 * @param hours - The hours of traffic.
 * @param days - How many days the report covers.
 * @returns The lines to print, without the heading.
 */
export function trafficLines(hours: TrafficHour[], days: number): string[] {
  const t = { requests: 0, cachedRequests: 0, bytes: 0, cachedBytes: 0, threats: 0, pageViews: 0 };
  const status = new Counter<number>();
  const countries = new Counter<string>();
  const countryThreats = new Counter<string>();
  const perDay = new Counter<string>();
  for (const h of hours) {
    const s = h.sum;
    for (const k of Object.keys(t) as (keyof typeof t)[]) t[k] += s[k];
    perDay.add(h.dimensions.datetime.slice(0, 10), s.requests);
    for (const x of s.responseStatusMap) status.add(x.edgeResponseStatus, x.requests);
    for (const x of s.countryMap) {
      countries.add(x.clientCountryName, x.requests);
      countryThreats.add(x.clientCountryName, x.threats);
    }
  }
  const lines = [
    `Requests: ${t.requests}   page views: ${t.pageViews}   data sent: ${mib(t.bytes)}   threats: ${t.threats}`,
    `Answered from Cloudflare's cache: ${pct(t.cachedRequests, t.requests)} of requests, ${pct(t.cachedBytes, t.bytes)} of data`,
  ];
  if (days > 1) {
    lines.push('', '-- Per day (UTC)');
    for (const day of [...perDay.keys()].sort()) lines.push(`${day}  ${num(perDay.get(day) ?? 0, 7)}`);
  }
  lines.push(
    '',
    "-- Status codes at the edge (403 and 429 are mostly Cloudflare's own blocks;",
    '   5xx here means the tunnel or the server failed visitors)',
  );
  for (const code of [...status.keys()].sort((a, b) => a - b)) {
    lines.push(`${num(status.get(code) ?? 0, 7)}  ${code}${code >= 500 ? '   <-- check' : ''}`);
  }
  lines.push('', '-- Top 10 countries (requests, threats)');
  for (const [name, n] of countries.top(10)) lines.push(`${num(n, 7)} ${num(countryThreats.get(name) ?? 0, 6)}  ${name}`);
  return lines;
}

/**
 * The security section's lines.
 * @param events - The security events.
 * @param capped - Whether a day hit the query's limit.
 * @returns The lines to print, without the heading.
 */
export function securityLines(events: SecurityEvent[], capped: boolean): string[] {
  // "skip" events are rules letting a request through (Portainer's skip of the
  // flood limit: Todd's own use), and linkMaze is AI Labyrinth leading a crawler
  // astray: neither is a block, so they are shown apart.
  const skips = events.filter((e) => e.action === 'skip');
  const maze = events.filter((e) => e.source === 'linkMaze');
  const acted = events.filter((e) => e.action !== 'skip' && e.source !== 'linkMaze');
  const lines = [
    `Blocked or challenged: ${acted.length}${capped ? ' (at least: a day hit the query limit)' : ''}   AI Labyrinth: ${maze.length}   allowed past a rule (skip): ${skips.length}`,
    '',
    '-- By rule (count, action, source, rule)',
  ];
  const byRule = new Counter<string>();
  for (const e of acted) byRule.add(JSON.stringify([e.action, e.source, (e.description || '-').slice(0, 60)]));
  for (const [key, n] of byRule.top(15)) {
    const [action, source, desc] = JSON.parse(key) as [string, string, string];
    lines.push(`${num(n, 7)}  ${action.padEnd(18)} ${source.padEnd(15)} ${desc}`);
  }
  lines.push('', '-- Top 10 blocked or challenged paths');
  const paths = new Counter<string>();
  for (const e of acted) paths.add(e.clientRequestPath);
  for (const [path, n] of paths.top(10)) lines.push(`${num(n, 7)}  ${path.slice(0, 90)}`);
  lines.push('', '-- Top 5 countries of blocked or challenged requests');
  const countries = new Counter<string>();
  for (const e of acted) countries.add(e.clientCountryName);
  for (const [name, n] of countries.top(5)) lines.push(`${num(n, 7)}  ${name}`);
  return lines;
}

/**
 * Whether a blocked path is a scanner's: decoded up to three times, since probes hide `.env` as `%252e`.
 * @param path - The request's path.
 * @returns True for paths only scanners ask for.
 */
export function isScannerPath(path: string): boolean {
  let p = path;
  for (let i = 0; i < 3; i++) {
    try {
      p = decodeURIComponent(p);
    } catch {
      break;
    }
  }
  return SCANNER_PATH.test(p);
}

/**
 * A time as Todd reads it: Pacific, with PST or PDT.
 * @param iso - The time (UTC, ISO).
 * @returns For example "Dec 30, 6:29 AM PST".
 */
export function pacific(iso: string): string {
  return new Date(iso).toLocaleString('en-US', {
    timeZone: 'America/Los_Angeles', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  });
}

/**
 * The flood limit's blocks as bursts: scanners' bursts counted, the rest (real site
 * paths: people, or bots reading real pages) listed one per line, to see whether
 * the limit stops real visitors. A visitor is a network and country together,
 * never an IP address; the browser shown is the burst's first.
 * @param events - The security events (only the rate-limit blocks are used).
 * @returns The lines to print, without the heading.
 */
export function floodLines(events: SecurityEvent[]): string[] {
  const blocks = events.filter((e) => e.source === 'ratelimit' && e.action !== 'skip');
  type Burst = { first: string; last: number; country: string; ua: string; n: number; scan: number; paths: Counter<string> };
  const open = new Map<string, Burst>();
  const bursts: Burst[] = [];
  for (const e of [...blocks].sort((a, b) => byText(a.datetime, b.datetime))) {
    // Not the browser name: scanners change it with every request.
    const who = JSON.stringify([e.clientAsn, e.clientCountryName]);
    const t = Date.parse(e.datetime);
    let b = open.get(who);
    if (!b || t - b.last >= BURST_GAP_MS) {
      b = { first: e.datetime, last: t, country: e.clientCountryName, ua: e.userAgent || '-', n: 0, scan: 0, paths: new Counter() };
      open.set(who, b);
      bursts.push(b);
    }
    b.last = t;
    b.n++;
    if (isScannerPath(e.clientRequestPath)) b.scan++;
    b.paths.add(e.clientRequestPath.replace(/\d+/g, 'N'));
  }
  const site = bursts.filter((b) => b.scan * 2 < b.n);
  const scanBlocks = blocks.length - site.reduce((s, b) => s + b.n, 0);
  const lines = [
    `Blocked: ${blocks.length}   scanner bursts: ${bursts.length - site.length} (${scanBlocks} blocks)   bursts on real site paths: ${site.length}`,
    '(the free plan logs only some blocks: counts are at least these)',
  ];
  if (site.length) {
    lines.push('', '-- Bursts on real site paths (Pacific time, blocks, country, top paths, browser)');
    for (const b of site) {
      const top = b.paths.top(3).map(([p, n]) => `${n}x ${p.slice(0, 40)}`).join(', ');
      lines.push(`  ${pacific(b.first).padEnd(22)} ${num(b.n, 4)}  ${b.country.padEnd(3)} ${top}`, `      ${b.ua.slice(0, 80)}`);
    }
  }
  return lines;
}

/**
 * The tunnels section's lines.
 * @param tunnels - The tunnels.
 * @returns One line per tunnel, by name.
 */
export function tunnelLines(tunnels: Tunnel[]): string[] {
  return [...tunnels]
    .sort((a, b) => byText(a.name, b.name))
    .map((t) => {
      const conns = t.connections ?? [];
      const colos = [...new Set(conns.map((c) => c.colo_name ?? '?'))].sort();
      return `${t.name.padEnd(18)} ${t.status.padEnd(9)} ${conns.length} connections  ${colos.join(' ')}`;
    });
}

/**
 * The Access sign-ins section's lines.
 * @param logs - The sign-ins.
 * @returns Counts by app, kind and outcome.
 */
export function accessLines(logs: AccessRequest[]): string[] {
  const counts = new Counter<string>();
  for (const r of logs) {
    const app = (r.app_domain || '?').split('.')[0] ?? '?';
    const kind = r.connection === 'nonidentity' ? 'service token' : `person (${r.connection || '?'})`;
    counts.add(JSON.stringify([app, kind, r.allowed ? 'allowed' : 'DENIED']));
  }
  if (!counts.size) return ['(none)'];
  const lines = [...counts.entries()]
    .map(([key, n]) => [JSON.parse(key) as [string, string, string], n] as const)
    .sort(([a], [b]) => byText(a.join('\u0000'), b.join('\u0000')))
    .map(([[app, kind, outcome], n]) => `${num(n, 7)}  ${app.padEnd(20)} ${kind.padEnd(22)} ${outcome}`);
  if (logs.length >= ACCESS_LIMIT) lines.push(`(at least: the list stops at ${ACCESS_LIMIT})`);
  return lines;
}

/**
 * Reads the report's length from the command line.
 * @param args - The arguments after the command.
 * @returns The number of days (1 by default), or null when the arguments are wrong.
 */
export function parseDays(args: string[]): number | null {
  if (!args.length) return 1;
  if (args.length > 1 || !/^\d+$/.test(args[0] ?? '')) return null;
  const days = Number(args[0]);
  return days >= 1 && days <= MAX_DAYS ? days : null;
}

/**
 * Builds the whole report.
 * @param days - How many days back, ending at the start of this hour (UTC).
 * @param now - The current time (tests pass their own).
 * @returns The report's lines.
 */
export async function cloudflareReport(days: number, now = new Date()): Promise<string[]> {
  const end = new Date(now);
  end.setUTCMinutes(0, 0, 0);
  const start = new Date(end.getTime() - days * 86_400_000);
  const out: string[] = [];
  const section = (title: string): void => {
    out.push('', `== ${title}`);
  };

  const token = keychainToken();
  if (!token) {
    section('Traffic and security events');
    out.push(`(not available: no Keychain item '${KEYCHAIN_SERVICE}'; see deploy/README.md, "Cloudflare report")`);
  } else {
    section(`Traffic at Cloudflare's edge, last ${days} day${days === 1 ? '' : 's'} (${utc(start).slice(0, 16)} to ${utc(end).slice(0, 16)} UTC)`);
    const traffic = await graphql(token, TRAFFIC_QUERY, { z: ZONE_TAG, a: utc(start), b: utc(end) });
    if (traffic.ok) out.push(...trafficLines(traffic.value.httpRequests1hGroups as TrafficHour[], days));
    else out.push(`(not available: ${traffic.error})`);

    section('Security events (what Cloudflare blocked or challenged)');
    const events: SecurityEvent[] = [];
    let capped = false;
    let error = '';
    for (let a = start; a < end && !error; ) {
      const b = new Date(Math.min(a.getTime() + 86_400_000, end.getTime()));
      const day = await graphql(token, EVENTS_QUERY, { z: ZONE_TAG, a: utc(a), b: utc(b), n: EVENT_LIMIT });
      if (!day.ok) error = day.error;
      else {
        const got = day.value.firewallEventsAdaptive as SecurityEvent[];
        capped ||= got.length >= EVENT_LIMIT;
        events.push(...got);
      }
      a = b;
    }
    if (error) out.push(`(not available: ${error})`);
    else out.push(...securityLines(events, capped));

    section('Flood limit (over 60 requests in 10 s from one visitor): who it stopped');
    out.push(...(error ? [`(not available: ${error})`] : floodLines(events)));
  }

  section('Cloudflare Tunnels');
  const tunnels = cfJson<Tunnel[]>(['tunnels', 'list', '--is-deleted', 'false']);
  out.push(...(tunnels.ok ? tunnelLines(tunnels.value) : [`(not available: ${tunnels.error})`]));

  section('Access sign-ins (count, app, kind, outcome)');
  const logs = cfJson<AccessRequest[]>([
    'zero-trust', 'access', 'logs', 'access-requests', 'list',
    '--since', utc(start), '--until', utc(end), '--limit', String(ACCESS_LIMIT),
    '--fields', 'app_domain,connection,allowed',
  ]);
  out.push(...(logs.ok ? accessLines(logs.value) : [`(not available: ${logs.error})`]));
  return out;
}
