// The site's page (web/dist/index.html) and its security headers (step 7.0's
// CSP check; Fastify serves it in phase 9, plan "Serving without nginx").
//
// The Content Security Policy allows no inline script at all, and inline
// styles only with this request's nonce. Vuetify writes its theme colors into
// one <style> tag at start-up; it marks that tag with the nonce, which the app
// reads from <meta name="csp-nonce"> (web/src/plugins/vuetify.ts). Vue's own
// style bindings go through the CSSOM (element.style), which a CSP allows.
// index.html is sent no-cache, so a fresh nonce on every load costs nothing; the
// desktop page also carries its viewer's login (GET /api/me's answer), so it is private.

import { randomBytes } from 'node:crypto';

/** What web/index.html holds where each request's nonce goes. */
export const NONCE_PLACEHOLDER = '__CSP_NONCE__';

/** A fresh nonce: 128 random bits, base64. */
export function newNonce(): string {
  return randomBytes(16).toString('base64');
}

/**
 * What web/index.html holds where the page's login goes: GET /api/me's answer, in a
 * `<script type="application/json">` the app reads at start-up (web/src/stores/user.ts),
 * so the first page doesn't wait for a separate /api/me trip.
 */
export const LOGIN_PLACEHOLDER = '__CASSY_ME__';

/**
 * The page with this request's nonce, and its login, filled in.
 *
 * @param template - the app's index.html
 * @param nonce - this request's nonce
 * @param login - GET /api/me's answer, null when logged out; undefined leaves it out, and the app asks /api/me itself
 * @returns the page
 * @remarks The login is JSON with every `<` written as `\u003c`, so nothing in it (a name) can end the tag.
 *   Replacer functions keep a `$` in a name from being read as a replacement pattern.
 */
export function pageHtml(template: string, nonce: string, login?: object | null): string {
  const loginText = login === undefined ? '' : JSON.stringify(login).replaceAll('<', '\\u003c');
  return template.replaceAll(NONCE_PLACEHOLDER, () => nonce).replaceAll(LOGIN_PLACEHOLDER, () => loginText);
}

/**
 * The Content Security Policy for the site's pages.
 *
 * @param nonce - this request's nonce, the only way an inline style may run
 * @returns the policy
 * @remarks `frame-ancestors 'self'`: only our own pages may show the site in a frame
 *   (the mobile app's page for the main site, Todd 2026-12-25); every other site is
 *   still refused, which is the clickjacking guard. The app's own page keeps
 *   `'none'` (site.ts), so the app never ends up inside its own frame.
 */
export function contentSecurityPolicy(nonce: string): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    `style-src 'self' 'nonce-${nonce}'`,
    "img-src 'self'",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ].join('; ');
}

/** The headers sent with the page (index.html). HSTS is Cloudflare's. */
export function pageHeaders(nonce: string): Record<string, string> {
  return {
    'Content-Security-Policy': contentSecurityPolicy(nonce),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    // The desktop page carries its viewer's login: kept by nobody but that browser, never shared by cookie.
    'Cache-Control': 'private, no-cache',
    Vary: 'Cookie',
    'Content-Type': 'text/html; charset=utf-8',
  };
}
