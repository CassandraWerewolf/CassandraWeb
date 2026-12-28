// The footer's Discord count (src/discord/online.ts) and GET /api/discord.
import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { fakeAuth } from '../support/fake-auth.ts';
import {
  DISCORD_FRESH_MS,
  DISCORD_RETRY_MS,
  DISCORD_WIDGET_URL,
  discordOnline,
  readDiscordOnline,
} from '../../src/discord/online.ts';

const widget = (body: unknown, status = 200) =>
  (async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status })) as unknown as typeof fetch;

describe('reading the count', () => {
  it('keeps only presence_count, asks the widget address with no redirects', async () => {
    let asked: { url: string; init: RequestInit | undefined } | null = null;
    const fake = (async (url: string, init?: RequestInit) => {
      asked = { url, init };
      return new Response(JSON.stringify({ presence_count: 24, members: [{ username: 'someone' }] }), { status: 200 });
    }) as unknown as typeof fetch;
    expect(await readDiscordOnline(fake)).toBe(24);
    expect(asked!.url).toBe(DISCORD_WIDGET_URL);
    expect(asked!.init?.redirect).toBe('error');
  });

  it('null for anything else, and never throws', async () => {
    expect(await readDiscordOnline(widget({ presence_count: 5 }, 403))).toBeNull();
    expect(await readDiscordOnline(widget('not json'))).toBeNull();
    expect(await readDiscordOnline(widget({ presence_count: '24' }))).toBeNull();
    expect(await readDiscordOnline(widget({ presence_count: -1 }))).toBeNull();
    expect(await readDiscordOnline(widget({ presence_count: 2.5 }))).toBeNull();
    expect(await readDiscordOnline(widget({}))).toBeNull();
    expect(await readDiscordOnline(widget(JSON.stringify({ presence_count: 1, pad: 'x'.repeat(300_000) })))).toBeNull();
    const down = (async () => {
      throw new TypeError('network down');
    }) as unknown as typeof fetch;
    expect(await readDiscordOnline(down)).toBeNull();
  });
});

describe('keeping it', () => {
  function counting(answers: (number | null)[]) {
    let reads = 0;
    const fake = (async () => {
      const next = answers[Math.min(reads++, answers.length - 1)];
      return next === null ? new Response('', { status: 500 }) : new Response(JSON.stringify({ presence_count: next }), { status: 200 });
    }) as unknown as typeof fetch;
    return { fake, reads: () => reads };
  }

  it('reads once in 10 minutes; requests during a read share it', async () => {
    let t = 0;
    const d = counting([24, 30]);
    const online = discordOnline({ fetch: d.fake, now: () => t });
    expect(await Promise.all([online(), online(), online()])).toEqual([24, 24, 24]);
    expect(d.reads()).toBe(1);
    t += DISCORD_FRESH_MS - 1;
    expect(await online()).toBe(24);
    expect(d.reads()).toBe(1);
    t += 1;
    expect(await online()).toBe(30);
    expect(d.reads()).toBe(2);
  });

  it('a failed read keeps the last good number and tries again after a minute', async () => {
    let t = 0;
    const d = counting([24, null, 26]);
    const online = discordOnline({ fetch: d.fake, now: () => t });
    expect(await online()).toBe(24);
    t += DISCORD_FRESH_MS;
    expect(await online()).toBe(24);
    t += DISCORD_RETRY_MS - 1;
    expect(await online()).toBe(24);
    expect(d.reads()).toBe(2);
    t += 1;
    expect(await online()).toBe(26);
  });

  it('null until Discord has answered once', async () => {
    const online = discordOnline({ fetch: counting([null]).fake, now: () => 0 });
    expect(await online()).toBeNull();
  });
});

describe('GET /api/discord', () => {
  const app = (online: () => Promise<number | null>) =>
    buildApp({ logLevel: 'silent', trustProxy: false, discordWidget: false }, { auth: fakeAuth(), live: null, discordOnline: online });

  it('logged in: the count, and nothing else', async () => {
    const a = app(async () => 24);
    const res = await a.inject({ method: 'GET', url: '/api/discord', headers: { cookie: 'who=player' } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ online: 24 });
    const unknown = app(async () => null);
    expect((await unknown.inject({ method: 'GET', url: '/api/discord', headers: { cookie: 'who=player' } })).json()).toEqual({ online: null });
    await a.close();
    await unknown.close();
  });

  it('logged out: 401, and Discord is not asked', async () => {
    let asked = 0;
    const a = app(async () => (asked++, 24));
    expect((await a.inject({ method: 'GET', url: '/api/discord' })).statusCode).toBe(401);
    expect(asked).toBe(0);
    await a.close();
  });
});
