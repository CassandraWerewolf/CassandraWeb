// Logging in from a page lands back on exactly that page: path, query and #.
import { expect, test } from '@playwright/test';
import { fillLogin, logIn, USERS } from './helpers';

test('logging in on a game page keeps its address', async ({ page }) => {
  const address = '/game/3526360/votes?player=x#day-2';
  await page.goto(address);
  await logIn(page, USERS.a);
  const url = new URL(page.url());
  expect(url.pathname + url.search + url.hash).toBe(address);
});

test('logging in on a Fun Stats address keeps the stat and the row count', async ({ page }) => {
  const address = '/stats?stat=9&top=25';
  await page.goto(address);
  // A page that needs a login opens the dialog itself.
  await expect(page.getByText('Login Required')).toBeVisible();
  await fillLogin(page, USERS.a);
  await expect(page.getByRole('heading', { name: 'Fun Statistics' })).toBeVisible();
  const url = new URL(page.url());
  expect(url.pathname + url.search).toBe(address);
});
