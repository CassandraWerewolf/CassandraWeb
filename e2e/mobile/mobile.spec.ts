// The mobile app on the real API (phase 8.2): the built app at /m/, served by the
// API as in production, against the throwaway database. Mb Ann (fixtures.sql,
// users 4001-4004, game 4000) plays one game with chat rooms; OrderWolfA (985,
// game 524) has orders to give. The tabs stay mounted side by side (only one
// shown), so text is looked for among what's visible.
import { expect, test, type Page } from '@playwright/test';
import { PASSWORD } from '../helpers';
import { appUrl } from './app';

/**
 * Logs in on the app's own login screen and waits for the Games tab.
 *
 * @param page - the browser page
 * @param name - the test user's name
 */
async function logIn(page: Page, name: string): Promise<void> {
  await page.goto(`${appUrl()}/m/login`);
  await page.getByLabel('User name').fill(name);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: /log in/i }).click();
  await expect(page).toHaveURL(`${appUrl()}/m/`);
}

test('log in; the game card, chat, and sign-ups', async ({ page }) => {
  await logIn(page, 'Mb Ann');
  await expect(page.getByText('Mobile game').filter({ visible: true }).first()).toBeVisible();

  await page.getByRole('button', { name: /^Chat/ }).click();
  await expect(page).toHaveURL(`${appUrl()}/m/chat`);
  await expect(page.getByText('Mb window').filter({ visible: true }).first()).toBeVisible();

  await page.getByRole('button', { name: 'Sign-ups' }).click();
  await expect(page).toHaveURL(`${appUrl()}/m/signups`);
  await expect(page.getByText('Pn signup').filter({ visible: true }).first()).toBeVisible();
});

test('a plain address opens its screen; a line posted in a room shows there', async ({ page }) => {
  await logIn(page, 'Mb Ann');
  await page.goto(`${appUrl()}/m/chat/400001`);
  const box = page.locator('.composer-input');
  await expect(box).toBeVisible();
  const line = `From the phone ${Date.now()}`;
  await box.click();
  await page.keyboard.type(line);
  await page.getByRole('button', { name: /send/i }).click();
  await expect(page.locator('.bubble', { hasText: line })).toBeVisible();
});

test('a line posted in one window shows in another at once, through the live stream', async ({ page, context }) => {
  await logIn(page, 'Mb Ann');
  const other = await context.newPage();
  await other.goto(`${appUrl()}/m/chat/400001`);
  await expect(other.locator('.composer-input')).toBeVisible();
  await page.goto(`${appUrl()}/m/chat/400001`);
  const line = `Seen elsewhere ${Date.now()}`;
  await page.locator('.composer-input').click();
  await page.keyboard.type(line);
  await page.getByRole('button', { name: /send/i }).click();
  // No reload in the other window. The test API has no Valkey: the outbox poll finds the line within 2 s.
  await expect(other.locator('.bubble', { hasText: line })).toBeVisible({ timeout: 10_000 });
});

test('give an order from the game card', async ({ page }) => {
  await logIn(page, 'OrderWolfA');
  await page.getByLabel(/^Game actions/).first().click();
  await expect(page.getByText('Your orders')).toBeVisible();
  await page.getByRole('button', { name: /Give order|Replace order/ }).waitFor();
  // Kill is the first action; any living target.
  await page.locator('.v-chip-group').nth(1).locator('.v-chip').filter({ hasNotText: 'OrderWolfA' }).first().click();
  await page.getByRole('button', { name: /Give order|Replace order/ }).click();
  await expect(page.getByText('In effect')).toBeVisible();

  // Lock for dawn (after a confirm), then unlock again.
  await page.getByRole('button', { name: "I'm ready for dawn: lock" }).click();
  await page.getByRole('button', { name: 'Yes, lock' }).click();
  const lockedPanel = page.getByRole('dialog').getByText('Locked for dawn');
  await expect(lockedPanel).toBeVisible();
  await page.getByRole('button', { name: 'Unlock my orders' }).click();
  await page.getByRole('button', { name: 'Yes, unlock' }).click();
  await expect(lockedPanel).toBeHidden();
  await expect(page.getByRole('button', { name: "I'm ready for dawn: lock" })).toBeVisible();
});

test('a wrong password is refused on the login screen', async ({ page }) => {
  await page.goto(`${appUrl()}/m/login`);
  await page.getByLabel('User name').fill('Mb Ann');
  await page.getByLabel('Password', { exact: true }).fill(`${PASSWORD}-wrong`);
  await page.getByRole('button', { name: /log in/i }).click();
  await expect(page.getByRole('alert')).toContainText("That user name and password don't match.");
  await expect(page).toHaveURL(`${appUrl()}/m/login`);
});

test('Settings shows the version; log out: the login screen, and the app is closed to the logged out', async ({ page }) => {
  await logIn(page, 'Mb Ann');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  // The build's version under Log out, for problem reports: the commit and the day.
  await expect(page.getByText(/^Version [0-9a-f]{7} · [A-Z][a-z]{2} \d{1,2}$/)).toBeVisible();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(`${appUrl()}/m/login`);
  // A screen of the app now asks for a login first, and remembers where you were headed.
  await page.goto(`${appUrl()}/m/chat/400001`);
  await expect(page).toHaveURL(`${appUrl()}/m/login?next=/chat/400001`);
});

test('the app installs its service worker, and opens with no connection', async ({ page, context }) => {
  await page.goto(`${appUrl()}/m/login`);
  // Installed and running: every file it keeps was there to keep (a missing one fails the install).
  await expect
    .poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state))
    .toBe('activated');
  await page.reload(); // the worker now handles the page, and keeps a copy of it
  await expect(page.getByRole('button', { name: /log in/i })).toBeVisible();

  await context.setOffline(true);
  await page.goto(`${appUrl()}/m/chat/400001`);
  await expect(page.getByText("You're offline")).toBeVisible();
  await context.setOffline(false);
});
