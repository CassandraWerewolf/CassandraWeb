// The Cloudflare report's counting and formatting (src/reports/cloudflare.ts),
// without Cloudflare: fixed sample answers in the shapes the API and cf give.
import { describe, expect, it } from 'vitest';
import {
  accessLines,
  floodLines,
  isScannerPath,
  pacific,
  parseDays,
  securityLines,
  trafficLines,
  tunnelLines,
  utc,
  type SecurityEvent,
  type TrafficHour,
} from '../../src/reports/cloudflare.ts';

const hour = (datetime: string, requests: number, extra: Partial<TrafficHour['sum']> = {}): TrafficHour => ({
  dimensions: { datetime },
  sum: {
    requests,
    cachedRequests: 0,
    bytes: 1048576,
    cachedBytes: 0,
    threats: 0,
    pageViews: 1,
    responseStatusMap: [{ edgeResponseStatus: 200, requests }],
    countryMap: [{ clientCountryName: 'US', requests, threats: 0 }],
    ...extra,
  },
});

const event = (
  action: string,
  source: string,
  description: string | null,
  path = '/',
  country = 'US',
  datetime = '2026-12-30T14:29:00Z',
  clientAsn = '64500',
): SecurityEvent => ({
  action,
  source,
  description,
  clientRequestPath: path,
  clientCountryName: country,
  datetime,
  clientAsn,
  userAgent: 'Mozilla/5.0 (Linux; Android 10; K)',
});

/** A flood-limit block. */
const flood = (path: string, datetime: string, clientAsn = '64500', country = 'CA'): SecurityEvent =>
  event('block', 'ratelimit', 'Flood limit', path, country, datetime, clientAsn);

describe('cf-report', () => {
  it('reads the number of days: 1 by default, 1 to 7, nothing else', () => {
    expect(parseDays([])).toBe(1);
    expect(parseDays(['3'])).toBe(3);
    expect(parseDays(['7'])).toBe(7);
    for (const bad of [['0'], ['8'], ['x'], ['-1'], ['2', '3'], ['1.5']]) expect(parseDays(bad)).toBeNull();
  });

  it('formats times for the API without milliseconds', () => {
    expect(utc(new Date('2026-12-28T07:00:00.123Z'))).toBe('2026-12-28T07:00:00Z');
  });

  it('adds up traffic, lists days only for longer reports, and flags 5xx', () => {
    const hours = [
      hour('2026-12-27T10:00:00Z', 30, { cachedRequests: 15, responseStatusMap: [{ edgeResponseStatus: 200, requests: 28 }, { edgeResponseStatus: 502, requests: 2 }] }),
      hour('2026-12-28T01:00:00Z', 10, { threats: 4, countryMap: [{ clientCountryName: 'DE', requests: 10, threats: 4 }] }),
    ];
    const one = trafficLines(hours, 1);
    expect(one[0]).toBe('Requests: 40   page views: 2   data sent: 2.0 MiB   threats: 4');
    expect(one[1]).toBe("Answered from Cloudflare's cache: 38% of requests, 0% of data");
    expect(one).not.toContain('-- Per day (UTC)');
    expect(one).toContain('      2  502   <-- check');
    expect(one).toContain('     38  200');
    expect(one.slice(-2)).toEqual(['     30      0  US', '     10      4  DE']);
    const two = trafficLines(hours, 2);
    expect(two).toContain('2026-12-27       30');
    expect(two).toContain('2026-12-28       10');
  });

  it('keeps skips and AI Labyrinth apart from blocks, and counts by rule, path and country', () => {
    const lines = securityLines(
      [
        event('block', 'firewallCustom', 'Probe paths', '/.env', 'NL'),
        event('block', 'firewallCustom', 'Probe paths', '/.env', 'NL'),
        event('managed_challenge', 'ratelimit', null, '/api/login'),
        event('skip', 'firewallCustom', 'Portainer'),
        event('block', 'linkMaze', 'maze'),
      ],
      false,
    );
    expect(lines[0]).toBe('Blocked or challenged: 3   AI Labyrinth: 1   allowed past a rule (skip): 1');
    expect(lines).toContain('      2  block              firewallCustom  Probe paths');
    expect(lines).toContain('      1  managed_challenge  ratelimit       -');
    expect(lines).toContain('      2  /.env');
    expect(lines).toContain('      2  NL');
    expect(securityLines([], true)[0]).toContain('(at least: a day hit the query limit)');
  });

  it('tells scanner paths from real ones, decoding hidden dots', () => {
    for (const p of ['/.env', '/%2f%2eenv.vault', '/%252e%2565nv', '/xmlrpc.php', '/.git/config', '/wp-login.php', '/backup.sql']) {
      expect(isScannerPath(p), p).toBe(true);
    }
    for (const p of ['/', '/api/front', '/api/events', '/assets/ChatPage-Dl.css', '/game/12', '/player/Envy']) {
      expect(isScannerPath(p), p).toBe(false);
    }
  });

  it('writes times in Pacific, with PST or PDT', () => {
    expect(pacific('2026-12-30T14:29:00Z')).toBe('Dec 30, 6:29 AM PST');
    expect(pacific('2026-07-04T19:00:00Z')).toBe('Jul 4, 12:00 PM PDT');
  });

  it('flood limit: counts scanner bursts, lists bursts on real site paths, never by IP', () => {
    const events = [
      // A scanner: one network, many probes (and a real page among them).
      ...['/.env', '/xmlrpc.php', '/a.php', '/'].map((p, i) => flood(p, `2026-12-30T10:00:0${i}Z`, '64501', 'NL')),
      // A phone on its front page, then again 5 minutes later: two bursts.
      ...Array.from({ length: 3 }, (_, i) => flood('/api/front/markers', `2026-12-30T14:29:0${i}Z`)),
      flood('/api/discord', '2026-12-30T14:29:05Z'),
      flood('/api/front', '2026-12-30T14:34:00Z'),
      // Not flood-limit blocks: ignored here.
      event('block', 'firewallCustom', 'Block probes', '/.env'),
      event('skip', 'ratelimit', 'Portainer', '/api/status'),
    ];
    const lines = floodLines(events);
    expect(lines[0]).toBe('Blocked: 9   scanner bursts: 1 (4 blocks)   bursts on real site paths: 2');
    const shown = lines.join('\n');
    expect(shown).toContain('Dec 30, 6:29 AM PST       4  CA  3x /api/front/markers, 1x /api/discord');
    expect(shown).toContain('Dec 30, 6:34 AM PST       1  CA  1x /api/front');
    expect(shown).not.toContain('64500');
    expect(floodLines([])).toEqual(['Blocked: 0   scanner bursts: 0 (0 blocks)   bursts on real site paths: 0', '(the free plan logs only some blocks: counts are at least these)']);
  });

  it('lists tunnels by name with their places, and counts sign-ins', () => {
    expect(
      tunnelLines([
        { name: 'ssh-ovh', status: 'healthy', connections: [{ colo_name: 'sea10' }, { colo_name: 'sea06' }, { colo_name: 'sea10' }] },
        { name: 'cassandraweb-ovh', status: 'down' },
      ]),
    ).toEqual(['cassandraweb-ovh   down      0 connections  ', 'ssh-ovh            healthy   3 connections  sea06 sea10']);
    expect(accessLines([])).toEqual(['(none)']);
    expect(
      accessLines([
        { app_domain: 'ssh.cassandrawerewolf.com', connection: 'nonidentity', allowed: true },
        { app_domain: 'portainer.cassandrawerewolf.com', connection: 'google', allowed: false },
        { app_domain: 'ssh.cassandrawerewolf.com', connection: 'nonidentity', allowed: true },
      ]),
    ).toEqual(['      1  portainer            person (google)        DENIED', '      2  ssh                  service token          allowed']);
  });
});
