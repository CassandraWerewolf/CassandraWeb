// The site's page and its security headers (server/src/web/page.ts), and the
// saved-choices cleaner (server/src/prefs/prefs.ts).
import { describe, expect, it } from 'vitest';
import { cleanPrefs } from '../../src/prefs/prefs.ts';
import { contentSecurityPolicy, newNonce, NONCE_PLACEHOLDER, pageHeaders, pageHtml } from '../../src/web/page.ts';

describe('the page and its Content Security Policy', () => {
  it('a fresh 128-bit nonce each time', () => {
    const a = newNonce();
    expect(Buffer.from(a, 'base64')).toHaveLength(16);
    expect(newNonce()).not.toBe(a);
  });

  it('fills every placeholder with the nonce', () => {
    const html = `<meta name="csp-nonce" content="${NONCE_PLACEHOLDER}"><x a="${NONCE_PLACEHOLDER}">`;
    expect(pageHtml(html, 'abc')).toBe('<meta name="csp-nonce" content="abc"><x a="abc">');
  });

  it('no inline or eval script; inline style only with the nonce; nothing from other sites', () => {
    const csp = contentSecurityPolicy('n0nce');
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|https?:|\*/);
    expect(csp).toContain("style-src 'self' 'nonce-n0nce'");
    // Only our own pages may frame the site (the mobile app's page for it).
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).not.toContain("frame-ancestors 'none'");
    expect(csp).toContain("img-src 'self'");
  });

  it('the page is never cached and carries the other headers', () => {
    const h = pageHeaders('x');
    expect(h['Cache-Control']).toBe('private, no-cache');
    expect(h.Vary).toBe('Cookie');
    expect(h['X-Content-Type-Options']).toBe('nosniff');
    expect(h['Referrer-Policy']).toBe('strict-origin-when-cross-origin');
  });
});

describe('cleaning saved choices', () => {
  it('keeps the known sections, drops unknown ones and column widths', () => {
    expect(
      cleanPrefs({
        version: 1,
        footer: { hidden: ['stats'] },
        tables: { hidden: { t: ['a'] }, widths: { t: { a: 5 } } },
        surprise: 1,
      }),
    ).toEqual({ version: 1, footer: { hidden: ['stats'] }, tables: { hidden: { t: ['a'] } } });
  });

  it('a section that no longer fits is dropped, the rest kept', () => {
    expect(cleanPrefs({ version: 1, footer: { hidden: 'all' }, playerPage: { hideEmpty: true } })).toEqual({
      version: 1,
      playerPage: { hideEmpty: true },
    });
  });

  it('anything else becomes an empty document', () => {
    expect(cleanPrefs(null)).toEqual({ version: 1 });
    expect(cleanPrefs('x')).toEqual({ version: 1 });
  });
});
