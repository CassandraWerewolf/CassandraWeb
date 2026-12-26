// The game chat on the real API (step 7.5): a line PnA posts reaches PnB's open room
// in a second browser through the live stream, without a reload; PnA gives and cancels
// a game order on the Game Orders tab; and the game's moderator makes a room on the
// chat setup page, which is still there after a reload.
import { expect, test } from '@playwright/test';
import { logIn, USERS } from './helpers';

// fixtures.sql: game 740 (thread 1740), In Progress, moderated by PnMod; room 7401
// "Pn wolves" holds PnA's and PnB's seats; PnA's seat has one action, view (living targets).
const ROOM_PAGE = '/game/1740/chat/7401';

test("a post shows in another player's open room", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  for (const [page, name] of [[a, USERS.a], [b, USERS.b]] as const) {
    await page.goto('/');
    await logIn(page, name);
    await page.goto(ROOM_PAGE);
    await expect(page.locator('.room-name')).toHaveText('Pn wolves');
  }

  const text = `Who do we take tonight? ${Date.now()}`;
  await a.getByLabel('Message', { exact: true }).fill(text);
  await a.getByLabel('Message', { exact: true }).press('Enter');
  await expect(a.locator('.panel')).toContainText(text);
  // The live stream brings it to PnB (the 2-second fallback, with no Valkey here).
  await expect(b.locator('.panel')).toContainText(text, { timeout: 10_000 });
});

test('the moderator makes a room on the setup page', async ({ page }) => {
  await page.goto('/');
  await logIn(page, USERS.mod);
  await page.goto('/game/1740/chat/setup');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Chat Setup for Pn running');

  await page.getByRole('button', { name: 'Add a Chat Room' }).click();
  const editor = page.locator('.v-overlay--active');
  await editor.getByLabel('Room name').fill('Pn seers');
  await editor.getByLabel('PnA').check();
  await editor.getByRole('button', { name: 'Make Room' }).click();
  await expect(page.getByText('Made the room "Pn seers" with 1 player and every moderator.')).toBeVisible();

  await page.reload();
  await expect(page.locator('.room-row', { hasText: 'Pn seers' })).toBeVisible();
});

test('a player gives and cancels an order on the Game Orders tab', async ({ page }) => {
  await page.goto('/');
  await logIn(page, USERS.a);
  await page.goto(ROOM_PAGE);
  // A current player's side column opens on Game Orders.
  await page.getByLabel('Target for view').selectOption({ label: 'PnB' });
  await page.getByRole('button', { name: 'Submit' }).click();
  await expect(page.getByText('Your view order is in.')).toBeVisible();
  await expect(page.getByText('view → PnB')).toBeVisible();

  await page.getByRole('link', { name: 'Cancel', exact: true }).click();
  await expect(page.getByText('Your view order is canceled.')).toBeVisible();
  await expect(page.getByText('view → PnB')).toHaveCount(0);
});
