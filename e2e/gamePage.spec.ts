// A game page's first trip: the thread number's answer is the game's summary,
// so the page asks for the summary only once (fewer waits per page, 2026-12-28).
import { expect, test } from '@playwright/test';
import { logIn, USERS } from './helpers';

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
