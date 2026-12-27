// The BGG client (src/bgg/client.ts) and the XML API's user answer
// (src/bgg/user.ts). No BGG: a fake fetch answers.
import { describe, expect, it } from 'vitest';
import { bggGet, bggUserAgent, setBggUserAgent, SITE_USER_AGENT } from '../../src/bgg/client.ts';
import { TEST_BGG_USER_AGENT } from '../setup-bgg-agent.ts';
import { avatarLinkFromXml } from '../../src/bgg/user.ts';

function fakeFetch(make: () => Response) {
  const seen: RequestInit[] = [];
  const f = (async (_url: string | URL | Request, init?: RequestInit) => {
    seen.push(init ?? {});
    return make();
  }) as typeof fetch;
  return { f, seen };
}

describe('bggGet', () => {
  it('sends exactly the User-Agent set at start-up, and the bearer only when given; follows no redirects', async () => {
    const { f, seen } = fakeFetch(() => new Response('ok'));
    expect(new TextDecoder().decode((await bggGet('https://boardgamegeek.com/x', { fetch: f, bearer: 'tok' }))!)).toBe('ok');
    await bggGet('https://cf.geekdo-static.com/y.png', { fetch: f });
    expect(seen.map((i) => i.headers)).toEqual([{ 'User-Agent': TEST_BGG_USER_AGENT, Authorization: 'Bearer tok' }, { 'User-Agent': TEST_BGG_USER_AGENT }]);
    expect(seen.every((i) => i.redirect === 'manual' && i.signal instanceof AbortSignal)).toBe(true);
  });

  it('sends nothing while no BGG User-Agent is set, and another site can be given its own', async () => {
    const { f, seen } = fakeFetch(() => new Response('ok'));
    setBggUserAgent(null);
    try {
      expect(await bggGet('https://boardgamegeek.com/x', { fetch: f })).toBeNull();
      expect(seen).toHaveLength(0);
      expect(await bggGet('https://media.giphy.com/x.gif', { fetch: f, userAgent: SITE_USER_AGENT })).not.toBeNull();
      expect(seen.map((i) => i.headers)).toEqual([{ 'User-Agent': SITE_USER_AGENT }]);
    } finally {
      setBggUserAgent(TEST_BGG_USER_AGENT);
    }
    expect(bggUserAgent()).toBe(TEST_BGG_USER_AGENT);
    // The public one isn't the value BGG's rule allowed before 2026-12-26.
    expect(SITE_USER_AGENT).not.toContain('CassandraWerewolf');
  });

  it('refuses http and anything that is not a URL, without asking', async () => {
    const { f, seen } = fakeFetch(() => new Response('ok'));
    expect(await bggGet('http://boardgamegeek.com/x', { fetch: f })).toBeNull();
    expect(await bggGet('file:///etc/passwd', { fetch: f })).toBeNull();
    expect(await bggGet('not a url', { fetch: f })).toBeNull();
    expect(seen).toEqual([]);
  });

  it.each([
    ['a redirect', () => new Response(null, { status: 302, headers: { location: 'https://example.com/' } })],
    ['the manual-redirect answer', () => Response.redirect('https://example.com/', 301)],
    ['an error', () => new Response('no', { status: 500 })],
    ['202 (BGG still preparing)', () => new Response('', { status: 202 })],
  ])('null on %s', async (_label, make) => {
    expect(await bggGet('https://boardgamegeek.com/x', { fetch: fakeFetch(make).f })).toBeNull();
  });

  it('null when the fetch fails or times out', async () => {
    const failing = (async () => {
      throw new TypeError('network down');
    }) as typeof fetch;
    expect(await bggGet('https://boardgamegeek.com/x', { fetch: failing })).toBeNull();
    const slow = ((_u: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)))) as typeof fetch;
    expect(await bggGet('https://boardgamegeek.com/x', { fetch: slow, timeoutMs: 20 })).toBeNull();
  });

  it('stops reading past the size limit', async () => {
    let pulled = 0;
    const endless = () =>
      new Response(
        new ReadableStream<Uint8Array>({
          pull(c) {
            pulled++;
            c.enqueue(new Uint8Array(1000));
          },
        }),
      );
    expect(await bggGet('https://boardgamegeek.com/x', { fetch: fakeFetch(endless).f, maxBytes: 5000 })).toBeNull();
    expect(pulled).toBeLessThan(20);
    const exact = () => new Response(new Uint8Array(5000));
    expect((await bggGet('https://boardgamegeek.com/x', { fetch: fakeFetch(exact).f, maxBytes: 5000 }))?.byteLength).toBe(5000);
  });
});

describe('avatarLinkFromXml', () => {
  const user = (attrs: string, inner: string) => `<?xml version="1.0" encoding="utf-8"?><user ${attrs}>${inner}</user>`;
  it.each([
    ['a link', user('id="1" name="A"', '<avatarlink value="https://cf.geekdo-static.com/avatars/avatar_id5.png" />'), 'https://cf.geekdo-static.com/avatars/avatar_id5.png'],
    ['attributes in another order', user('name="A" id="1"', '<firstname value=""/><avatarlink  value = "https://x/avatar_id5.png"/>'), 'https://x/avatar_id5.png'],
    ['entities decoded', user('id="1"', '<avatarlink value="https://x/a.png?b=1&amp;c=2" />'), 'https://x/a.png?b=1&c=2'],
    ['N/A', user('id="1"', '<avatarlink value="N/A" />'), ''],
    ['no avatarlink', user('id="1"', '<firstname value="A" />'), ''],
    ['an unknown user (empty id)', user('id="" name=""', '<avatarlink value="N/A" />'), false],
    ['an error answer', '<error><message>Invalid username specified</message></error>', null],
    ['not XML', '<html><body>Cloudflare</body></html>', null],
    ['empty', '', null],
  ])('%s', (_label, xml, want) => {
    expect(avatarLinkFromXml(xml)).toBe(want);
  });
});
