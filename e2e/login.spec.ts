// Logging in from a page lands back on exactly that page: path, query and #.
import { expect, test } from '@playwright/test';
import { logIn, USERS } from './helpers';

test('logging in on a game page keeps its address', async ({ page }) => {
  const address = '/game/3526360/votes?player=x#day-2';
  await page.goto(address);
  await logIn(page, USERS.a);
  const url = new URL(page.url());
  expect(url.pathname + url.search + url.hash).toBe(address);
});
