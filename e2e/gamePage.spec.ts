// A game page's first trip: the thread number's answer is the game's summary,
// so the page asks for the summary only once, and the built site's page carries
// its viewer's login, so a first load doesn't ask /api/me (fewer waits per page,
// 2026-12-28).
import { expect, test } from '@playwright/test';
import { DIST_URL, logIn, USERS } from './helpers';

// fixtures.sql: game 740 (thread 1740), In Progress, PnA holds a seat.
test('a game page gets its summary with the thread lookup, not in a second call', async ({ page }) => {
  await page.goto('/');
  await logIn(page, USERS.a);

  const asked: string[] = [];
  page.on('request', (r) => asked.push(new URL(r.url()).pathname));
  const seats = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/games/740/seats');
  await page.goto('/game/1740');
  await seats;

  expect(asked).toContain('/api/threads/1740');
  expect(asked).not.toContain('/api/games/740');
});

test("the built site's page carries the login: a first load asks no /api/me, logged in or out", async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => asked.push(new URL(r.url()).pathname));

  await page.goto(DIST_URL + '/ranks');
  await expect(page.getByText('Log In', { exact: true })).toBeVisible();
  expect(asked).not.toContain('/api/me');

  await logIn(page, USERS.a);
  asked.length = 0;
  const seats = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/games/740/seats');
  await page.goto(DIST_URL + '/game/1740');
  await seats;
  await expect(page.getByText(`Welcome, ${USERS.a}`)).toBeVisible();
  expect(asked).not.toContain('/api/me');
  expect(asked).not.toContain('/api/games/740');
});
