// Logging in from a page lands back on exactly that page: path, query and #.
import { expect, test } from '@playwright/test';
import { fillLogin, USERS } from './helpers';

test('logging in on a game page keeps its address', async ({ page }) => {
  // Fixture game 740 (thread 1740). Game pages need a login: the dialog opens itself.
  const address = '/game/1740/votes?player=x#day-2';
  await page.goto(address);
  await expect(page.getByText('Login Required')).toBeVisible();
  await fillLogin(page, USERS.a);
  await expect(page.getByRole('heading', { name: /Votes from Pn running/ })).toBeVisible();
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

test('logging in on a player page keeps its address', async ({ page }) => {
  const address = '/player/PnB/games-played?x=1#top';
  await page.goto(address);
  await expect(page.getByText('Login Required')).toBeVisible();
  await fillLogin(page, USERS.a);
  await expect(page.getByRole('heading', { name: 'Games Played Stats for PnB' })).toBeVisible();
  const url = new URL(page.url());
  expect(url.pathname + url.search + url.hash).toBe(address);
});
