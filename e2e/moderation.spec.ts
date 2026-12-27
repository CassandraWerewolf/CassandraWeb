// The moderator tools on the real API (step 7.4): a game's moderator changes a
// detail and a seat from the game page, and both are still there after a reload,
// so the save reached the database. A player sees no tools on the same game.
import { expect, test, type Page } from '@playwright/test';
import { logIn, USERS } from './helpers';

// fixtures.sql: game 741 (thread 1741), In Progress, moderated by PnMod; PnA holds seat 74101.
const GAME_PAGE = '/game/1741';

/**
 * The editor that is open now (a closed one stays in the page until its fade ends).
 * @param page - The browser page.
 * @returns The open editor's overlay.
 */
const openEditor = (page: Page) => page.locator('.v-overlay--active');

test("a moderator's title and seat edits are saved", async ({ page }) => {
  await page.goto('/');
  await logIn(page, USERS.mod);
  await page.goto(GAME_PAGE);
  await expect(page.getByText('Moderator Controls')).toBeVisible();

  await page.getByRole('button', { name: 'Change the title' }).click();
  const title = page.getByLabel('Title', { exact: true });
  await title.fill('Pn other, renamed');
  await openEditor(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText('The title is saved.')).toBeVisible();

  await page.getByRole('button', { name: "Change PnA's seat" }).click();
  await page.getByLabel('Role name', { exact: true }).fill('Harbor Seer');
  await openEditor(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByText("PnA's seat is saved.")).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Pn other, renamed');
  await expect(page.getByRole('cell', { name: 'Harbor Seer' })).toBeVisible();
});

test('a player gets no moderator tools', async ({ page }) => {
  await page.goto('/');
  await logIn(page, USERS.a);
  await page.goto(GAME_PAGE);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(page.getByText('Moderator Controls')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Change the title' })).toHaveCount(0);
});

// Writing to BGG as yourself (Todd, 2026-12-27): the test API has CASSY_BGG_WRITE
// off, so the real server refuses to send and says so in the form, which stays open.
test("a moderator's GeekMail form lists the players and shows the server's answer", async ({ page }) => {
  await page.goto('/');
  await logIn(page, USERS.mod);
  await page.goto('/game/1740');
  await page.getByText('GeekMail players', { exact: true }).click();
  const form = openEditor(page);
  await expect(form.getByText('PnA, PnB')).toBeVisible();
  await form.getByLabel('Subject', { exact: true }).fill('Day 2');
  await form.getByLabel('Message', { exact: true }).fill('Votes are in.');
  await form.getByLabel('BGG password', { exact: true }).fill('not-a-real-password');
  await form.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(form.getByText("Cassandra isn't sending anything to BGG right now, so nothing was sent.")).toBeVisible();
  await expect(form.getByLabel('Message', { exact: true })).toHaveValue('Votes are in.');
});
