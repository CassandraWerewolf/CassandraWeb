// The site's page (web/dist/index.html) and its security headers (step 7.0's
// CSP check; Fastify serves it in phase 9, plan "Serving without nginx").
//
// The Content Security Policy allows no inline script at all, and inline
// styles only with this request's nonce. Vuetify writes its theme colors into
// one <style> tag at start-up; it marks that tag with the nonce, which the app
// reads from <meta name="csp-nonce"> (web/src/plugins/vuetify.ts). Vue's own
// style bindings go through the CSSOM (element.style), which a CSP allows.
// index.html is sent no-cache, so a fresh nonce on every load costs nothing.

import { randomBytes } from 'node:crypto';

/** What web/index.html holds where each request's nonce goes. */
export const NONCE_PLACEHOLDER = '__CSP_NONCE__';

/** A fresh nonce: 128 random bits, base64. */
export function newNonce(): string {
  return randomBytes(16).toString('base64');
}

/** The page with this request's nonce filled in. */
export function pageHtml(template: string, nonce: string): string {
  return template.replaceAll(NONCE_PLACEHOLDER, nonce);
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
    'Cache-Control': 'no-cache',
    'Content-Type': 'text/html; charset=utf-8',
  };
}
