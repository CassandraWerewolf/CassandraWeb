// The game page's own Node code (step 5.3): the post cleaner's BGG profile,
// the next collector scan, the calendar end, and requests refused before
// anything is read. The SQL rules are tested in test/db/api-game.test.ts.
import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/api/app.ts';
import { calendarEnd, nextScan } from '../../src/games/page.ts';
import { isBggImage, postHtml } from '../../src/html/postHtml.ts';
import { safeHtml } from '../../src/html/safeHtml.ts';
import { fakeAuth } from '../support/fake-auth.ts';

describe('BGG posts', () => {
  it("keeps BGG's quotes, paragraphs and formatting", () => {
    const quote = "<div class='quote'><div class='quotetitle'><p><b>A wrote:</b></p></div><div class='quotebody'>hi</div></div><p>[b]x</p>";
    expect(postHtml(quote)).toBe(
      '<div class="quote"><div class="quotetitle"><p><b>A wrote:</b></p></div><div class="quotebody">hi</div></div><p>[b]x</p>',
    );
    expect(postHtml('<center><font color="#FF0000"><strike>gone</strike></font></center>')).toBe(
      '<center><font color="#FF0000"><strike>gone</strike></font></center>',
    );
  });

  it('keeps only known class names', () => {
    expect(postHtml('<span class="rollstring evil-hook">6</span>')).toBe('<span class="rollstring">6</span>');
    expect(postHtml('<div class="nope">x</div>')).toBe('<div>x</div>');
  });

  it("shows BGG's images and turns other sites' images into links", () => {
    const emoticon = '<img src="https://cf.geekdo-static.com/images/smilies/smile.gif" border="0" alt=":)" class="emoticon">';
    expect(postHtml(emoticon)).toBe('<img src="https://cf.geekdo-static.com/images/smilies/smile.gif" alt=":)" class="emoticon">');
    expect(postHtml('<img src="https://media.giphy.com/x.gif">')).toBe(
      '<a href="https://media.giphy.com/x.gif" target="_blank" rel="noopener noreferrer">[image: media.giphy.com]</a>',
    );
    expect(postHtml('<img src="http://cf.geekdo-static.com/a.gif">')).toContain('[image: cf.geekdo-static.com]');
    expect(isBggImage('https://cf.geekdo-images.com/pic.jpg')).toBe(true);
    expect(isBggImage('https://geekdo-images.com.evil.example/pic.jpg')).toBe(false);
  });

  it('points relative links at BGG', () => {
    expect(postHtml('<a href="/thread/123">t</a>')).toBe('<a href="https://boardgamegeek.com/thread/123">t</a>');
  });

  it('removes scripts, event handlers and javascript links', () => {
    expect(postHtml('<p onclick="x()">a</p><script>alert(1)</script>')).toBe('<p>a</p>');
    expect(postHtml('<a href="javascript:alert(1)">x</a>')).toBe('<a>x</a>');
    expect(postHtml('<img src="javascript:alert(1)">')).toBe(' '); // an empty result is one space, as before
    expect(postHtml('<div class="quote" style="position:fixed">q</div>')).toBe('<div class="quote">q</div>');
  });

  it('leaves the ordinary cleaner as it was', () => {
    expect(safeHtml('<div class="quote"><img src="https://media.giphy.com/x.gif">x</div>', ['img'])).toBe(
      '<img src="https://media.giphy.com/x.gif">x',
    );
  });
});

describe("the collector's next scan", () => {
  const at = (iso: string) => Temporal.Instant.from(iso);
  it('is the first slot minute after now', () => {
    expect(nextScan([5, 35], at('2026-12-24T10:20:00Z'))?.toString()).toBe('2026-12-24T10:35:00Z');
    expect(nextScan([5, 35], at('2026-12-24T10:40:00Z'))?.toString()).toBe('2026-12-24T11:05:00Z');
    expect(nextScan([20], at('2026-12-24T10:20:00Z'))?.toString()).toBe('2026-12-24T11:20:00Z');
  });
  it('is null without slots', () => {
    expect(nextScan([], at('2026-12-24T10:20:00Z'))).toBeNull();
  });
});

describe('the calendar end', () => {
  it('is the day after the end, else the start plus the expected length', () => {
    expect(calendarEnd('2026-12-01T06:00:00Z', '2026-12-20T06:00:00Z', 30)).toBe('2026-12-21T06:00:00Z');
    expect(calendarEnd('2026-12-01T06:00:00Z', null, 30)).toBe('2026-12-31T06:00:00Z');
    expect(calendarEnd('2026-12-01T06:00:00Z', null, null)).toBeNull();
  });
});

describe('the game page endpoints', () => {
  it('refuse a bad posts request before reading anything', async () => {
    const app = buildApp({ logLevel: 'silent', trustProxy: false }, { auth: fakeAuth(), live: null });
    for (const url of ['/api/games/5/posts?who=someone', '/api/games/5/posts?limit=101', '/api/games/5/posts?after=-1', '/api/threads/abc']) {
      const res = await app.inject({ method: 'GET', url, headers: { cookie: 'who=player' } });
      expect(res.statusCode, url).toBe(400);
      expect(res.json().error).toBe('bad_request');
    }
    await app.close();
  });
});
