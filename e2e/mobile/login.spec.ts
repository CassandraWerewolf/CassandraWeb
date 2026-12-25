// One login for the mobile app and the main site (one site, one cookie), as
// production serves them: the built site at / and the built app at /m/ on one
// origin (the API, e2e/run.sh). A login in either is the other's at once, in
// another tab and in the app's Full site frame (BroadcastChannel); a logout on the
// site sends the app to its login screen with the screen it was on kept; "Keep me
// logged in" and "Permanent Login" decide whether the cookie outlives the browser.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { fillLogin, PASSWORD } from '../helpers';
import { appUrl } from './app';

/**
 * Logs in on the app's login screen.
 *
 * @param page - the browser page
 * @param name - the test user's name
 * @param keep - tick "Keep me logged in"
 */
async function appLogIn(page: Page, name: string, keep = false): Promise<void> {
  await page.goto(`${appUrl()}/m/login`);
  await page.getByLabel('User name').fill(name);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  if (keep) await page.getByText('Keep me logged in').click();
  await page.getByRole('button', { name: /log in/i }).click();
  await expect(page).toHaveURL(`${appUrl()}/m/`);
}

/**
 * The login cookie's expiry: -1 for one that ends with the browser.
 *
 * @param context - the browser context
 * @returns its expiry, in seconds since 1970
 */
async function loginCookieExpiry(context: BrowserContext): Promise<number> {
  const cookie = (await context.cookies(appUrl())).find((c) => c.name.startsWith('__Host-'));
  if (!cookie) throw new Error('no login cookie');
  return cookie.expires;
}

test('the app and the site share one login, both ways, in other tabs and in the frame', async ({ context, page }) => {
  // Log in on the app: the site in another tab is logged in.
  await appLogIn(page, 'Mb Ann');
  expect(await loginCookieExpiry(context)).toBe(-1); // not kept: ends with the browser
  const site = await context.newPage();
  await site.goto(`${appUrl()}/`);
  await expect(site.getByText('Welcome, Mb Ann')).toBeVisible();

  // Log out on the site: the app, on a chat room, goes to its login screen at once, keeping the room.
  await page.goto(`${appUrl()}/m/chat/400001`);
  await expect(page.locator('.composer-input')).toBeVisible();
  await site.getByText('Log Out', { exact: true }).click();
  await expect(page).toHaveURL(`${appUrl()}/m/login?next=/chat/400001`);

  // Log in on the site: the app, on its login screen, goes on to the room.
  await site.getByText('Log In', { exact: true }).click();
  await fillLogin(site, 'Mb Ann');
  await expect(page).toHaveURL(`${appUrl()}/m/chat/400001`);

  // The Full site tab: the site in the app's frame is logged in too.
  await page.goto(`${appUrl()}/m/`);
  await page.getByRole('button', { name: 'Full site' }).click();
  await expect(page.frameLocator('iframe.frame').getByText('Welcome, Mb Ann')).toBeVisible();

  // Log out in the app: the site's tab follows.
  await page.getByRole('button', { name: 'Sign-ups' }).click();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(`${appUrl()}/m/login`);
  await expect(site.getByText('Log In', { exact: true })).toBeVisible();
});

test('"Keep me logged in" in the app and "Permanent Login" on the site keep the cookie past the browser', async ({ browser }) => {
  const inDays = (expires: number) => (expires * 1000 - Date.now()) / 86_400_000;

  const app = await browser.newContext();
  const appPage = await app.newPage();
  await appLogIn(appPage, 'Mb Ann', true);
  expect(inDays(await loginCookieExpiry(app))).toBeGreaterThan(1);
  await app.close();

  const site = await browser.newContext();
  const sitePage = await site.newPage();
  await sitePage.goto(`${appUrl()}/`);
  await sitePage.getByText('Log In', { exact: true }).click();
  await sitePage.getByLabel('Permanent Login (less secure)').check();
  await fillLogin(sitePage, 'Mb Ann');
  expect(inDays(await loginCookieExpiry(site))).toBeGreaterThan(1);
  // And the app opened in that browser is logged in, with no login screen.
  await sitePage.goto(`${appUrl()}/m/`);
  await expect(sitePage).toHaveURL(`${appUrl()}/m/`);
  await expect(sitePage.getByRole('button', { name: 'Full site' })).toBeVisible();
  await site.close();
});
