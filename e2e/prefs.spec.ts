// Your choices follow you between browsers (step 7.0): a panel hidden in one
// browser is hidden in another for the same player, and not for anyone else.
import { expect, test } from '@playwright/test';
import { logIn, USERS } from './helpers';

const PANEL = 'In Progress (Fast)';

test('a front-page choice follows the player into a second browser', async ({ browser }) => {
  const first = await (await browser.newContext()).newPage();
  await first.goto('/');
  await logIn(first, USERS.a);
  const panelTitle = first.getByText(PANEL, { exact: true });
  await expect(panelTitle).toBeVisible();

  await first.getByRole('button', { name: 'Customize' }).click();
  const saved = first.waitForResponse((r) => r.url().endsWith('/api/me/prefs') && r.request().method() === 'PUT');
  await first.getByRole('checkbox', { name: `Show ${PANEL}` }).click();
  await first.getByRole('button', { name: 'Done' }).click();
  expect((await saved).status()).toBe(200);
  await expect(panelTitle).toBeHidden();

  // The same player in a fresh browser (nothing in its localStorage).
  const second = await (await browser.newContext()).newPage();
  await second.goto('/');
  await expect(second.getByText(PANEL, { exact: true })).toBeVisible(); // logged out: the classic layout
  await logIn(second, USERS.a);
  await expect(second.getByText(PANEL, { exact: true })).toBeHidden();

  // Someone else.
  const other = await (await browser.newContext()).newPage();
  await other.goto('/');
  await logIn(other, USERS.b);
  await expect(other.getByText(PANEL, { exact: true })).toBeVisible();
});
