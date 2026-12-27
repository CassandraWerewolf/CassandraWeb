// The physics setup page on the real API (step 7.6): a game's moderator opens a game that
// doesn't use physics yet, adds its first location with a new chat room, and after a
// reload the location, its room and the full set of tabs are there, so the save reached
// the database. A player of another game is refused.
import { expect, test } from '@playwright/test';
import { logIn, USERS } from './helpers';

// fixtures.sql: game 742 (thread 1742), Sign-up, moderated by PnMod, no physics setup.
const PHYSICS_PAGE = '/game/1742/physics';

test('a moderator starts physics with a first location and its own room', async ({ page }) => {
  await page.goto('/');
  await logIn(page, USERS.mod);
  await page.goto(PHYSICS_PAGE);
  await expect(page.getByText("This game doesn't use physics yet.")).toBeVisible();
  await expect(page.getByRole('tab')).toHaveText(['Locations (0)', 'Settings']);

  await page.getByRole('button', { name: 'Add a Location' }).click();
  const editor = page.locator('.v-overlay--active');
  await editor.getByLabel('Name', { exact: true }).fill('Harbor');
  await editor.getByLabel('Description (what players see; HTML allowed)').fill('<b>Salt</b><script>alert(1)</script> air');
  // Vuetify covers the select's input; its field takes the click.
  await editor.locator('.v-select', { hasText: 'Chat room for players standing here' }).click();
  await page.getByRole('option', { name: /Make a new room/ }).click();
  await editor.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('Added Harbor.')).toBeVisible();
  // Still on Locations, where the new place is.
  await expect(page.getByRole('tab', { selected: true })).toHaveText('Locations (1)');

  await page.reload();
  await expect(page.getByRole('tab')).toHaveText(['Players (1)', 'Locations (1)', 'Exits (0)', 'Items (0)', 'Templates (0)', 'Orders', 'Settings']);
  await page.getByRole('tab', { name: 'Locations (1)' }).click();
  const row = page.getByRole('row', { name: /Harbor/ });
  // The server cleaned the description and made a room named after the place.
  await expect(row).toContainText('Salt air');
  await expect(row.locator('td.desc b')).toHaveText('Salt');
  // Columns: Location, Description, Chat room.
  await expect(row.getByRole('cell').nth(2)).toHaveText('Harbor');
});

test('a player is refused the setup', async ({ page }) => {
  await page.goto('/');
  await logIn(page, USERS.a);
  await page.goto(PHYSICS_PAGE);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Physics Setup for Pn signup');
  await expect(page.getByRole('tab')).toHaveCount(0);
  await expect(page.getByText("Only this game's moderators can change it.")).toBeVisible();
});
