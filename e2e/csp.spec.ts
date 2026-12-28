// The built site under production's Content Security Policy (no inline scripts;
// inline styles only with the page's nonce): no page may break it, and Vuetify's
// theme must still apply (its <style> tag carries the nonce).
import { expect, test } from '@playwright/test';
import { DIST_URL, logIn, USERS } from './helpers';

// Public pages; the pages that need a login are checked below, after logging in.
const PAGES = ['/', '/active', '/ranks', '/pledge', '/help', '/help/moderators', '/help/physics', '/help/automod', '/password/request'];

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

  test('the game pages (login only) break no rule', async ({ page }) => {
    const violations: string[] = [];
    page.on('console', (m) => {
      if (/Content Security Policy/i.test(m.text())) violations.push(m.text());
    });
    await page.goto(DIST_URL + '/');
    await logIn(page, USERS.a);
    // Fixture game 740 (thread 1740), In Progress, PnA holds a seat (the notes column shows).
    for (const path of ['/game/1740', '/game/1740/tally', '/game/1740/tally?by=voter', '/game/1740/votes', '/game/1740/voteviewer', '/game/1740/all', '/game/1740/chat/7401', '/game/1740/physics']) {
      await page.goto(DIST_URL + path);
      await expect(page.getByText('Pn running').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
    }
    // Fixture game 744 (thread 1744) uses physics: the chat page's physics order form, and the setup page.
    for (const path of ['/game/1744/chat', '/game/1744/physics']) {
      await page.goto(DIST_URL + path);
      await expect(page.getByText('Pn physics').first()).toBeVisible();
      await page.waitForLoadState('networkidle');
    }
    await page.goto(DIST_URL + '/game/1744/chat');
    await expect(page.getByText('You are in Pn hall.')).toBeVisible();
    expect(violations).toEqual([]);
  });

  test('the player pages (login only) break no rule', async ({ page }) => {
    const violations: string[] = [];
    page.on('console', (m) => {
      if (/Content Security Policy/i.test(m.text())) violations.push(m.text());
    });
    await page.goto(DIST_URL + '/');
    await logIn(page, USERS.a);
    const pages: [string, string | RegExp][] = [
      ['/player/PnA', 'Player Stats for PnA'],
      ['/player/PnA/games-played', 'Games Played Stats for PnA'],
      ['/player/PnA/games-modded', 'Moderator Stats for PnA'],
      ['/player/PnA/with', 'PnA has played with...'],
      ['/player/PnA/with/PnB', /PnA has played with/],
      ['/profile/PnA', 'Profile for PnA'],
      ['/password', 'Change Password'],
      ['/notifications', 'Notifications'],
      ['/automod', 'Automod Templates'],
      ['/automod/template/3005', 'Am Start'],
      ['/automod/new', 'Start an Automod Game'],
    ];
    for (const [path, heading] of pages) {
      await page.goto(DIST_URL + path);
      await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
    }
    expect(violations).toEqual([]);
  });

  test('the admin pages (level 1) break no rule', async ({ page }) => {
    const violations: string[] = [];
    page.on('console', (m) => {
      if (/Content Security Policy/i.test(m.text())) violations.push(m.text());
    });
    await page.goto(DIST_URL + '/');
    await logIn(page, 'PnAdmin');
    const pages: [string, string][] = [
      ['/admin', 'Admin Index Page'],
      ['/admin/games', 'Cassandra Game IDs'],
      ['/admin/users', 'Cassandra Users'],
      ['/admin/nicknames', 'Vote Nicknames'],
      ['/admin/automod', 'Automod Games'],
    ];
    for (const [path, heading] of pages) {
      await page.goto(DIST_URL + path);
      await expect(page.getByRole('heading', { name: heading })).toBeVisible();
      await page.waitForLoadState('networkidle');
    }
    expect(violations).toEqual([]);
  });

  test('each load gets a different nonce', async ({ request }) => {
    const one = (await request.get(DIST_URL + '/')).headers()['content-security-policy'];
    const two = (await request.get(DIST_URL + '/')).headers()['content-security-policy'];
    expect(one).not.toBe(two);
  });
});
