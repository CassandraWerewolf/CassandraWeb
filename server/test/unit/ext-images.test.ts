// Outside images (Giphy, Tenor) through /ext/: the allow list, the rebuild,
// the route's headers and limits, and where posts and chat lines use it.
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { SITE_USER_AGENT } from '../../src/bgg/client.ts';
import { composeMessage } from '../../src/chat/rules.ts';
import { postHtml } from '../../src/html/postHtml.ts';
import { bareImages, concurrency, EXT_MAX_BYTES, EXT_MAX_FRAMES, extPath, extSource, extWebp } from '../../src/images/external.ts';
import { EXT_PER_MINUTE } from '../../src/images/routes.ts';
import { fakeAuth } from '../support/fake-auth.ts';

const GIF = 'https://media.giphy.com/media/abc123/giphy.gif';
const OURS = '/ext/media.giphy.com/media/abc123/giphy.gif.webp';

/** An animated GIF: `frames` frames of `width` × `height`, each a different gray. */
async function animatedGif(frames: number, width: number, height: number): Promise<Buffer> {
  const pics = await Promise.all(
    Array.from({ length: frames }, (_, i) =>
      sharp({ create: { width, height, channels: 3, background: { r: (i * 40) % 256, g: 0, b: 0 } } }).png().toBuffer(),
    ),
  );
  return sharp(pics, { join: { animated: true } }).gif().toBuffer();
}

/** A fake fetch that answers every request with `body` (status 200 unless given), recording the calls. */
function fakeFetch(body: Uint8Array | null, status = 200) {
  const calls: { url: string; headers: Record<string, string>; redirect: string | undefined }[] = [];
  const impl = (async (input: URL | string, init?: RequestInit) => {
    calls.push({ url: String(input), headers: init?.headers as Record<string, string>, redirect: init?.redirect });
    return new Response(body, { status, headers: status === 302 ? { Location: 'https://evil.example/x.gif' } : {} });
  }) as typeof fetch;
  return { impl, calls };
}

describe('extPath and extSource: only listed hosts and picture paths', () => {
  it('gives our address for Giphy and Tenor pictures, without the query', () => {
    expect(extPath(`${GIF}?cid=1&rid=giphy.gif`)).toBe(OURS);
    expect(extPath('https://media3.giphy.com/media/x/giphy.webp')).toBe('/ext/media3.giphy.com/media/x/giphy.webp.webp');
    expect(extPath('https://i.giphy.com/AbC.gif')).toBe('/ext/i.giphy.com/AbC.gif.webp');
    expect(extPath('https://media.tenor.com/AbCd-ef/tenor.gif')).toBe('/ext/media.tenor.com/AbCd-ef/tenor.gif.webp');
    expect(extPath('https://media1.tenor.com/images/f00/tenor.gif?itemid=7')).toBe('/ext/media1.tenor.com/images/f00/tenor.gif.webp');
    expect(extPath('https://MEDIA.GIPHY.COM/media/a/b.JPG')).toBe('/ext/media.giphy.com/media/a/b.JPG.webp');
  });

  it('refuses everything else', () => {
    for (const src of [
      'http://media.giphy.com/media/a/giphy.gif', // not https
      'https://i.imgflip.com/x.gif', // not listed
      'https://giphy.com/gifs/x.gif', // Giphy's pages, not its image servers
      'https://media.giphy.com.evil.example/a.gif',
      'https://93.184.216.34/a.gif', // an address
      'https://media.giphy.com:8443/a.gif', // a port
      'https://user@media.giphy.com/a.gif',
      'https://media.giphy.com/media/a/giphy.mp4', // not a picture
      'https://media.giphy.com/media/a/giphy', // no ending
      'https://media.giphy.com/media/a%2F..%2Fb.gif',
      `https://media.giphy.com/${'a'.repeat(500)}.gif`,
      'not an address',
    ]) {
      expect(extPath(src), src).toBeNull();
    }
    // A `..` is folded away by the address reader before the check, so it can't climb out.
    expect(extPath('https://media.giphy.com/media/../a.gif')).toBe('/ext/media.giphy.com/a.gif.webp');
  });

  it('reads back only addresses extPath made', () => {
    expect(extSource(OURS)).toBe(GIF);
    expect(extSource('/ext/evil.example/a.gif.webp')).toBeNull();
    expect(extSource('/ext/media.giphy.com/media/../a.gif.webp')).toBeNull();
    expect(extSource('/ext/media.giphy.com/a.gif')).toBeNull();
    expect(extSource('/ext/media.giphy.com@evil.example/a.gif.webp')).toBeNull();
    expect(extSource('/api/ext/media.giphy.com/a.gif.webp')).toBeNull();
  });
});

describe('extWebp: rebuilt, never stored', () => {
  it('sends an animated GIF back as an animated WebP at most 480 px wide, with no metadata', async () => {
    const gif = await animatedGif(3, 960, 100);
    const { impl, calls } = fakeFetch(gif);
    const webp = await extWebp(GIF, impl);
    expect(webp).not.toBeNull();
    const meta = await sharp(webp!, { animated: true }).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(480);
    expect(meta.pages).toBe(3);
    expect(meta.exif).toBeUndefined();
    expect(calls).toEqual([{ url: GIF, headers: { 'User-Agent': SITE_USER_AGENT }, redirect: 'manual' }]);
  });

  it('never enlarges a small picture', async () => {
    const png = await sharp({ create: { width: 100, height: 50, channels: 3, background: '#00f' } }).png().toBuffer();
    const meta = await sharp((await extWebp(GIF, fakeFetch(png).impl))!).metadata();
    expect(meta.width).toBe(100);
  });

  it('refuses redirects, misses, oversized answers, non-pictures, too many frames and pixels', async () => {
    expect(await extWebp(GIF, fakeFetch(null, 302).impl)).toBeNull();
    expect(await extWebp(GIF, fakeFetch(null, 404).impl)).toBeNull();
    expect(await extWebp(GIF, fakeFetch(new Uint8Array(EXT_MAX_BYTES + 1)).impl)).toBeNull();
    expect(await extWebp(GIF, fakeFetch(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')).impl)).toBeNull();
    expect(await extWebp(GIF, fakeFetch(await animatedGif(EXT_MAX_FRAMES + 1, 2, 2)).impl)).toBeNull();
    const huge = await sharp({ create: { width: 7000, height: 6000, channels: 3, background: '#fff' } }).png().toBuffer();
    expect(await extWebp(GIF, fakeFetch(huge).impl)).toBeNull();
  }, 30_000);
});

describe('GET /ext/…', () => {
  /** The app with a fake fetch answering a small GIF. */
  async function app() {
    const fetched = fakeFetch(await animatedGif(2, 20, 20));
    return { app: buildApp({ logLevel: 'silent', trustProxy: false, discordWidget: false }, { auth: fakeAuth(), live: null, extFetch: fetched.impl }), fetched };
  }

  it('answers WebP, cached a year, with nosniff and no cookie', async () => {
    const { app: a } = await app();
    const res = await a.inject({ method: 'GET', url: OURS });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['set-cookie']).toBeUndefined();
    expect((await a.inject({ method: 'HEAD', url: OURS })).statusCode).toBe(200);
  });

  it('answers 404 without fetching for anything not on the list, and never caches a 404', async () => {
    const { app: a, fetched } = await app();
    for (const url of ['/ext/evil.example/a.gif.webp', '/ext/media.giphy.com/a.mp4.webp', '/ext/']) {
      const res = await a.inject({ method: 'GET', url });
      expect(res.statusCode, url).toBe(404);
      expect(res.headers['cache-control']).toBe('no-store');
    }
    expect(fetched.calls).toEqual([]);
  });

  it('answers 404 when the outside host fails', async () => {
    const a = buildApp({ logLevel: 'silent', trustProxy: false, discordWidget: false }, { auth: fakeAuth(), live: null, extFetch: fakeFetch(null, 500).impl });
    expect((await a.inject({ method: 'GET', url: OURS })).statusCode).toBe(404);
  });

  it(`allows ${EXT_PER_MINUTE} a minute per address`, async () => {
    const { app: a } = await app();
    for (let i = 0; i < EXT_PER_MINUTE; i++) expect((await a.inject({ method: 'GET', url: OURS })).statusCode).toBe(200);
    const over = await a.inject({ method: 'GET', url: OURS });
    expect(over.statusCode).toBe(429);
    expect(Number(over.headers['retry-after'])).toBeGreaterThan(0);
  });
});

describe('concurrency', () => {
  it('runs at most the limit at once', async () => {
    const run = concurrency(4);
    let now = 0;
    let most = 0;
    await Promise.all(
      Array.from({ length: 12 }, () =>
        run(async () => {
          now += 1;
          most = Math.max(most, now);
          await new Promise((r) => setTimeout(r, 5));
          now -= 1;
        }),
      ),
    );
    expect(most).toBe(4);
  });
});

describe('where the pictures show', () => {
  it('posts: a Giphy or Tenor image through our address, linking to the original', () => {
    expect(postHtml(`<img src="${GIF}?cid=9" alt="lol" width="2000">`)).toBe(
      `<a href="${GIF}?cid=9" target="_blank" rel="noopener noreferrer"><img src="${OURS}" alt="lol" loading="lazy"></a>`,
    );
    // Already inside a link: no second link.
    expect(postHtml(`<a href="https://example.org/"><img src="${GIF}"></a>`)).toBe(
      `<a href="https://example.org/"><img src="${OURS}" alt="" loading="lazy"></a>`,
    );
  });

  it('chat: a bare Giphy or Tenor address becomes the picture; other addresses stay text', () => {
    expect(composeMessage(`look ${GIF}?cid=1`, [])?.html).toBe(
      `look <a href="${GIF}" target="_blank" rel="noopener noreferrer"><img src="${OURS}" alt="" loading="lazy"></a>`,
    );
    expect(composeMessage('https://i.imgflip.com/x.gif and https://example.org/a_b_c', [])?.html).toBe(
      'https://i.imgflip.com/x.gif and https://example.org/a_b_c',
    );
    // A typed <img> is removed, as before, even for a listed host; a link stays a link.
    expect(composeMessage(`<img src="${GIF}" onerror="x()">hi`, [])?.html).toBe('hi');
    expect(composeMessage(`<a href="${GIF}">${GIF}</a>`, [])?.html).toBe(`<a href="${GIF}">${GIF}</a>`);
    // **bold** around it doesn't stop it; the query's &amp; is read as &.
    expect(bareImages(`<b>${GIF}?a=1&amp;b=2</b>`)).toBe(
      `<b><a href="${GIF}" target="_blank" rel="noopener noreferrer"><img src="${OURS}" alt="" loading="lazy"></a></b>`,
    );
  });
});
