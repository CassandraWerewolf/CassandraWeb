import { isReactionEmoji, markMentions } from 'cassy-shared/chat';
import { describe, expect, it } from 'vitest';

const span = (name: string) => `<span class="mention">@${name}</span>`;

describe('markMentions', () => {
  it('wraps each mention of a visible name and lists the names once, in order', () => {
    expect(markMentions('hi @Bob and @Alice, @Bob again', ['Alice', 'Bob'])).toEqual({
      html: `hi ${span('Bob')} and ${span('Alice')}, ${span('Bob')} again`,
      names: ['Bob', 'Alice'],
    });
  });

  it('takes the longest name that fits, spaces included', () => {
    expect(markMentions('@Wolf 12 and @Wolf 1!', ['Wolf 1', 'Wolf 12'])).toEqual({
      html: `${span('Wolf 12')} and ${span('Wolf 1')}!`,
      names: ['Wolf 12', 'Wolf 1'],
    });
  });

  it("leaves names it wasn't given (hidden members), e-mail addresses and longer words alone", () => {
    const html = 'ask @Hidden or mail bob@Bob.com, not @Bobby';
    expect(markMentions(html, ['Bob'])).toEqual({ html, names: [] });
  });

  it('matches case and accents exactly, as the database does', () => {
    expect(markMentions('@bob @Bób', ['Bob']).names).toEqual([]);
  });

  it('finds names the cleaner escaped, and never changes a tag', () => {
    expect(markMentions('<b>@Tom &amp; Jerry</b> <a href="https://x.test/@Bob">@Bob</a>', ['Tom & Jerry', 'Bob'])).toEqual({
      html: `<b>${span('Tom &amp; Jerry')}</b> <a href="https://x.test/@Bob">${span('Bob')}</a>`,
      names: ['Tom & Jerry', 'Bob'],
    });
  });

  it('stays fast on a long run of "<" or "@" (CodeQL: polynomial regex)', () => {
    const started = performance.now();
    expect(markMentions('@' + '<'.repeat(50_000), ['Bob']).names).toEqual([]);
    expect(markMentions('x'.repeat(50_000) + ' @'.repeat(20_000), ['Bob']).names).toEqual([]);
    expect(performance.now() - started).toBeLessThan(200);
  });

  it('checks only the character next to the name', () => {
    expect(markMentions('é@Bob @Bobé (@Bob)', ['Bob'])).toEqual({ html: `é@Bob @Bobé (${span('Bob')})`, names: ['Bob'] });
  });
});

describe('isReactionEmoji', () => {
  it('takes one emoji, skin tones, joined sequences and flags included', () => {
    for (const e of ['👍', '👍🏽', '👨‍👩‍👧', '🇺🇸', '❤️', '1️⃣']) expect(isReactionEmoji(e)).toBe(true);
  });

  it('refuses text, two emoji and nothing', () => {
    for (const e of ['', 'a', 'ok', '👍👍', '<b>', '1']) expect(isReactionEmoji(e)).toBe(false);
  });
});
