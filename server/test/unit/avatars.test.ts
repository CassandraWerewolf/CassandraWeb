// Avatars (src/avatars/): which Bio values become a link, which BGG links may
// be downloaded, file names, turning a picture into our WebP, the refresh and
// the sweep. Ported from bin/test_avatar.php, plus the refresh and sweep,
// which had no tests. No BGG: a fake fetch answers, in a temporary folder.
import { TEST_BGG_USER_AGENT } from '../setup-bgg-agent.ts';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { saveWebp } from '../../src/avatars/image.ts';
import { avatarFileName, avatarLinkAllowed, avatarUrl, bggAvatarId } from '../../src/avatars/names.ts';
import { refreshAvatar, sweepAvatars, type AvatarRefreshDeps } from '../../src/avatars/refresh.ts';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'cassy-avatars-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

/** A plain red picture, as PNG unless another format is named. */
async function picture(width: number, height: number, format: 'png' | 'jpeg' | 'gif' | 'tiff' = 'png', alpha = 1): Promise<Uint8Array> {
  return sharp({ create: { width, height, channels: 4, background: { r: 200, g: 40, b: 40, alpha } } })
    .toFormat(format)
    .toBuffer();
}

describe('avatarUrl: only our own file names', () => {
  it.each([
    ['our file', '200-135556.webp', '/avatars/200-135556.webp'],
    ['null', null, null],
    ['empty', '', null],
    ['old Name.jpg value', 'Denise.jpg', null],
    ['path traversal', '../../etc/passwd', null],
    ['quote injection', "1-2.webp' onerror='alert(1)", null],
    ['temp file', '200-135556.webp.tmp', null],
    ['a new line after', '200-1.webp\n', null],
  ])('%s', (_label, file, want) => {
    expect(avatarUrl(file)).toBe(want);
  });
});

describe("avatarLinkAllowed: BGG's image servers over https only", () => {
  it.each([
    ['BGG CDN', 'https://cf.geekdo-static.com/avatars/avatar_id135556.png', true],
    ['the bare domain', 'https://geekdo-static.com/avatars/avatar_id1.png', true],
    ['plain http', 'http://cf.geekdo-static.com/avatars/avatar_id1.png', false],
    ['look-alike host', 'https://geekdo-static.com.evil.example/a.png', false],
    ['look-alike prefix', 'https://evilgeekdo-static.com/a.png', false],
    ['other host', 'https://example.com/avatar_id1.png', false],
    ['internal address', 'https://169.254.169.254/latest', false],
    ['not a URL', 'N/A', false],
  ])('%s', (_label, link, want) => {
    expect(avatarLinkAllowed(link)).toBe(want);
  });
});

describe('file names', () => {
  it("use BGG's avatar id", () => {
    expect(bggAvatarId('https://cf.geekdo-static.com/avatars/avatar_id135556.png')).toBe('135556');
    expect(avatarFileName(200, 'https://cf.geekdo-static.com/avatars/avatar_id135556.png')).toBe('200-135556.webp');
  });

  it("without one, a CRC32 of the link, the same number as PHP's crc32 (so names don't change)", () => {
    expect(bggAvatarId('https://cf.geekdo-static.com/x.png')).toBe('2735808011');
  });
});

describe('saveWebp', () => {
  it.each([
    [300, 200, 128],
    [64, 64, 64],
    [90, 400, 90],
  ])('%ix%i becomes a %ix%i WebP and leaves no .tmp file', async (w, h, want) => {
    const path = join(dir, `${w}x${h}.webp`);
    expect(await saveWebp(await picture(w, h), path)).toBe(true);
    const meta = await sharp(path).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['webp', want, want]);
    expect(existsSync(`${path}.tmp`)).toBe(false);
  });

  it('crops the center square of a wide picture', async () => {
    // Left third blue, middle red, right third blue: the center square is all red.
    const wide = await sharp({ create: { width: 300, height: 100, channels: 3, background: { r: 0, g: 0, b: 255 } } })
      .composite([{ input: { create: { width: 100, height: 100, channels: 3, background: { r: 255, g: 0, b: 0 } } }, left: 100, top: 0 }])
      .png()
      .toBuffer();
    const path = join(dir, 'wide.webp');
    expect(await saveWebp(wide, path)).toBe(true);
    const { channels } = await sharp(path).stats();
    expect(channels[0]!.mean).toBeGreaterThan(240);
    expect(channels[2]!.mean).toBeLessThan(15);
  });

  it('keeps transparency', async () => {
    const path = join(dir, 'clear.webp');
    expect(await saveWebp(await picture(50, 50, 'png', 0.5), path)).toBe(true);
    const meta = await sharp(path).metadata();
    expect(meta.hasAlpha).toBe(true);
  });

  it('reads JPEG and GIF too', async () => {
    expect(await saveWebp(await picture(40, 40, 'jpeg'), join(dir, 'a.webp'))).toBe(true);
    expect(await saveWebp(await picture(40, 40, 'gif'), join(dir, 'b.webp'))).toBe(true);
  });

  it.each([
    ['not a picture', () => Promise.resolve(new TextEncoder().encode('<html>nope</html>'))],
    ['an SVG', () => Promise.resolve(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'))],
    ['a TIFF', () => picture(20, 20, 'tiff')],
    ['a cut-off PNG', async () => (await picture(200, 200)).subarray(0, 100)],
  ])('refuses %s and leaves no file', async (_label, make) => {
    const path = join(dir, 'bad.webp');
    expect(await saveWebp(await make(), path)).toBe(false);
    expect(await readdir(dir)).toEqual([]);
  });
});

// --- refreshAvatar with a fake BGG ---------------------------------------------

const LINK = 'https://cf.geekdo-static.com/avatars/avatar_id135556.png';
const userXml = (avatar: string) => `<?xml version="1.0" encoding="utf-8"?>
<user id="1234" name="Beowulf" termsofuse="https://boardgamegeek.com/xmlapi/termsofuse">
  <firstname value="" /><lastname value="" /><avatarlink value="${avatar}" /><yearregistered value="2006" />
</user>`;

interface Fake {
  deps: AvatarRefreshDeps;
  requests: { url: string; headers: Headers; redirect: RequestInit['redirect'] }[];
  stored: (string | null)[];
  /** Each markDeleted call, in order. */
  marks: boolean[];
}

function fakeBgg(answers: Record<string, () => Response | Promise<Response>>, storeOk = true, markOk = true): Fake {
  const requests: Fake['requests'] = [];
  const stored: (string | null)[] = [];
  const marks: boolean[] = [];
  const fetchFake = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({ url, headers: new Headers(init?.headers), redirect: init?.redirect });
    const answer = answers[url];
    return answer ? answer() : new Response('not found', { status: 404 });
  }) as typeof fetch;
  return {
    requests,
    stored,
    marks,
    deps: {
      dir,
      bggToken: 'test-token',
      fetch: fetchFake,
      store: async (file) => {
        stored.push(file);
        return storeOk;
      },
      markDeleted: async (deleted) => {
        marks.push(deleted);
        return markOk;
      },
    },
  };
}

const API = 'https://boardgamegeek.com/xmlapi2/user?name=Beowulf';

describe('refreshAvatar', () => {
  it('updated: downloads, saves, stores, then deletes the old file', async () => {
    const png = await picture(200, 200);
    await writeFile(join(dir, '200-1.webp'), 'old');
    const fake = fakeBgg({ [API]: () => new Response(userXml(LINK)), [LINK]: () => new Response(png) });
    expect(await refreshAvatar(200, 'Beowulf', '200-1.webp', fake.deps)).toBe('updated');
    expect(fake.stored).toEqual(['200-135556.webp']);
    expect(await readdir(dir)).toEqual(['200-135556.webp']);
    // The XML API gets the bearer; the picture doesn't. Both send the exact User-Agent.
    expect(fake.requests.map((r) => [r.url, r.headers.get('authorization')])).toEqual([
      [API, 'Bearer test-token'],
      [LINK, null],
    ]);
    for (const r of fake.requests) {
      expect(r.headers.get('user-agent')).toBe(TEST_BGG_USER_AGENT);
      expect(r.redirect).toBe('manual');
    }
  });

  it('unchanged: the same name and the file is there, so nothing is downloaded', async () => {
    await writeFile(join(dir, '200-135556.webp'), 'kept');
    const fake = fakeBgg({ [API]: () => new Response(userXml(LINK)) });
    expect(await refreshAvatar(200, 'Beowulf', '200-135556.webp', fake.deps)).toBe('unchanged');
    expect(fake.requests.map((r) => r.url)).toEqual([API]);
    expect(fake.stored).toEqual([]);
    // BGG knows the name, so any earlier "deleted" mark is cleared.
    expect(fake.marks).toEqual([false]);
  });

  it.each<[string, () => Response]>([
    ['BGG answers 404', () => new Response('<error><message>User not found</message></error>', { status: 404 })],
    ['an older answer: 200 with an empty id', () => new Response('<user id="" name=""><avatarlink value="N/A" /></user>')],
  ])('deleted (%s): the user is marked and keeps their last avatar', async (_label, answer) => {
    await writeFile(join(dir, '200-1.webp'), 'old');
    const fake = fakeBgg({ [API]: answer });
    expect(await refreshAvatar(200, 'Beowulf', '200-1.webp', fake.deps)).toBe('deleted');
    expect(fake.marks).toEqual([true]);
    expect(fake.stored).toEqual([]);
    expect(await readdir(dir)).toEqual(['200-1.webp']);
  });

  it('deleted, but the mark could not be saved: an error', async () => {
    const fake = fakeBgg({ [API]: () => new Response('gone', { status: 404 }) }, true, false);
    expect(await refreshAvatar(200, 'Beowulf', null, fake.deps)).toBe('error');
  });

  it('the same name but the file is missing: downloads it again', async () => {
    const fake = fakeBgg({ [API]: () => new Response(userXml(LINK)), [LINK]: async () => new Response(await picture(50, 50)) });
    expect(await refreshAvatar(200, 'Beowulf', '200-135556.webp', fake.deps)).toBe('updated');
    expect(await readdir(dir)).toEqual(['200-135556.webp']);
  });

  it('none: no avatar on BGG clears ours and deletes the file', async () => {
    await writeFile(join(dir, '200-1.webp'), 'old');
    const fake = fakeBgg({ [API]: () => new Response(userXml('N/A')) });
    expect(await refreshAvatar(200, 'Beowulf', '200-1.webp', fake.deps)).toBe('none');
    expect(fake.stored).toEqual([null]);
    expect(await readdir(dir)).toEqual([]);
  });

  it('none, with nothing to clear: changes nothing', async () => {
    const fake = fakeBgg({ [API]: () => new Response(userXml('')) });
    expect(await refreshAvatar(200, 'Beowulf', null, fake.deps)).toBe('none');
    expect(fake.stored).toEqual([]);
  });

  it('a file not named like ours is never deleted', async () => {
    await writeFile(join(dir, 'Denise.jpg'), 'someone else');
    const fake = fakeBgg({ [API]: () => new Response(userXml('N/A')) });
    expect(await refreshAvatar(200, 'Beowulf', 'Denise.jpg', fake.deps)).toBe('none');
    expect(await readdir(dir)).toEqual(['Denise.jpg']);
  });

  it.each<[string, Record<string, () => Response | Promise<Response>>]>([
    ['BGG down', { [API]: () => new Response('busy', { status: 503 }) }],
    ['rate limited', { [API]: () => new Response('slow down', { status: 429 }) }],
    ['unknown name', { [API]: () => new Response('<error><message>User not found</message></error>', { status: 200 }) }],
    ['a link off BGG', { [API]: () => new Response(userXml('https://example.com/avatar_id9.png')) }],
    ['the picture fails', { [API]: () => new Response(userXml(LINK)), [LINK]: () => new Response('gone', { status: 404 }) }],
    ['not a picture', { [API]: () => new Response(userXml(LINK)), [LINK]: () => new Response('<html>') }],
    ['a redirect', { [API]: () => new Response(userXml(LINK)), [LINK]: () => new Response(null, { status: 302, headers: { location: 'https://example.com/x.png' } }) }],
  ])('error (%s): nothing changes', async (_label, answers) => {
    await writeFile(join(dir, '200-1.webp'), 'old');
    const fake = fakeBgg(answers);
    expect(await refreshAvatar(200, 'Beowulf', '200-1.webp', fake.deps)).toBe('error');
    expect(fake.stored).toEqual([]);
    expect(fake.marks.filter((m) => m)).toEqual([]);
    expect(await readdir(dir)).toEqual(['200-1.webp']);
  });

  it('error without a token: BGG is not asked', async () => {
    const fake = fakeBgg({});
    expect(await refreshAvatar(200, 'Beowulf', null, { ...fake.deps, bggToken: null })).toBe('error');
    expect(fake.requests).toEqual([]);
  });

  it('error when storing fails: the old file stays, the new one is left for the sweep', async () => {
    await writeFile(join(dir, '200-1.webp'), 'old');
    const fake = fakeBgg({ [API]: () => new Response(userXml(LINK)), [LINK]: async () => new Response(await picture(50, 50)) }, false);
    expect(await refreshAvatar(200, 'Beowulf', '200-1.webp', fake.deps)).toBe('error');
    expect((await readdir(dir)).sort()).toEqual(['200-1.webp', '200-135556.webp']);
  });

  it('asks BGG for the name as given, encoded', async () => {
    const fake = fakeBgg({});
    await refreshAvatar(200, 'Two Words&x', null, fake.deps);
    expect(fake.requests[0]!.url).toBe('https://boardgamegeek.com/xmlapi2/user?name=Two%20Words%26x');
  });
});

describe('sweepAvatars', () => {
  it('deletes our unnamed files and .tmp leftovers once an hour old; leaves the rest', async () => {
    const old = new Date(Date.now() - 2 * 3_600_000);
    const files = ['1-1.webp', '1-2.webp', '2-1.webp.tmp', '3-1.webp', 'Denise.jpg', 'notes.txt'];
    for (const f of files) {
      await writeFile(join(dir, f), 'x');
      if (f !== '3-1.webp') await utimes(join(dir, f), old, old);
    }
    const named = new Set(['1-1.webp']);
    expect(await sweepAvatars(dir, named, false)).toBe(2);
    expect((await readdir(dir)).sort()).toEqual(files.slice().sort());
    expect(await sweepAvatars(dir, named, true)).toBe(2);
    // 1-1 is named, 3-1 is young, the others aren't ours.
    expect((await readdir(dir)).sort()).toEqual(['1-1.webp', '3-1.webp', 'Denise.jpg', 'notes.txt']);
  });
});
