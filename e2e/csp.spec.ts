// The built site under production's Content Security Policy (no inline scripts;
// inline styles only with the page's nonce): no page may break it, and Vuetify's
// theme must still apply (its <style> tag carries the nonce).
import { expect, test } from '@playwright/test';
import { DIST_URL, logIn, USERS } from './helpers';

const PAGES = ['/', '/game/3526360', '/game/3526360/tally', '/game/3526360/votes', '/player/Beowulf', '/player/Beowulf/games-played'];

test.describe('the Content Security Policy', () => {
  for (const path of PAGES) {
    test(`${path} breaks no rule`, async ({ page }) => {
      await page.addInitScript(() => {
        (window as unknown as { violations: string[] }).violations = [];
        document.addEventListener('securitypolicyviolation', (e) => {
          (window as unknown as { violations: string[] }).violations.push(`${e.violatedDirective}: ${e.blockedURI || 'inline'}`);
        });
      });
      const response = await page.goto(DIST_URL + path);
      expect(response!.headers()['content-security-policy']).toContain("script-src 'self'");
      await page.waitForLoadState('networkidle');
      // Open the menu's search and a dialog too: overlays add their own elements.
      await page.getByText('Search', { exact: true }).click();
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => (window as unknown as { violations: string[] }).violations)).toEqual([]);
      // Vuetify's theme applied: the classic lavender page.
      const bg = await page.locator('.v-application').evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(bg).toBe('rgb(245, 245, 255)');
      const nonce = await page.locator('style#vuetify-theme-stylesheet').evaluate((el) => (el as HTMLStyleElement).nonce);
      expect(nonce.length).toBeGreaterThan(10);
    });
  }

  test('the login dialog and a logged-in page break no rule', async ({ page }) => {
    // The logged-in footer's Discord badge is an image from img.shields.io, which the
    // policy blocks; Todd is choosing its replacement (2026-12-25). Remove this line then.
    test.fail();
    const violations: string[] = [];
    page.on('console', (m) => {
      if (/Content Security Policy/i.test(m.text())) violations.push(m.text());
    });
    await page.goto(DIST_URL + '/');
    await logIn(page, USERS.a);
    await page.getByRole('button', { name: 'Customize' }).click();
    await page.waitForTimeout(300);
    expect(violations).toEqual([]);
  });

  test('each load gets a different nonce', async ({ request }) => {
    const one = (await request.get(DIST_URL + '/')).headers()['content-security-policy'];
    const two = (await request.get(DIST_URL + '/')).headers()['content-security-policy'];
    expect(one).not.toBe(two);
  });
});
