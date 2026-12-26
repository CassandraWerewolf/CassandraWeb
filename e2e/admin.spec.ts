// The admin pages on the real API (step 7.7): an admin reaches them from the footer, gives
// a player the Staff level and back (the record lists both), adds a vote nickname and
// deletes it again; a player is refused.
import { expect, test } from '@playwright/test';
import { logIn } from './helpers';

// fixtures.sql: 1143 PnAdmin (level 1), 1145 PnRep (a player).
const ADMIN = 'PnAdmin';

test('an admin changes a level and back, and adds and deletes a nickname', async ({ page }) => {
  await page.goto('/');
  await logIn(page, ADMIN);
  await page.getByRole('link', { name: 'Admin Pages' }).click();
  await expect(page.getByRole('heading', { name: 'Admin Index Page' })).toBeVisible();

  await page.getByRole('link', { name: 'Users and levels' }).click();
  const row = page.getByRole('row', { name: /PnRep/ }).first();
  await expect(page.getByRole('row', { name: /PnAdmin/ }).first()).toContainText('you');
  for (const [choice, word] of [['Staff', 'Staff'], ['Player', 'Player']]) {
    await row.getByRole('button', { name: "Change PnRep's level" }).click();
    const editor = page.locator('.v-overlay--active');
    await editor.getByLabel(new RegExp(`^${choice}`)).check();
    await editor.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText(`PnRep is now ${word}.`)).toBeVisible();
    await expect(row.getByRole('cell').nth(2)).toHaveText(word);
  }
  // The record, newest first: back to Player, then to Staff.
  const record = page.locator('.changes tbody tr');
  await expect(record.nth(0)).toContainText(/PnRep\s*Staff\s*Player\s*PnAdmin/);
  await expect(record.nth(1)).toContainText(/PnRep\s*Player\s*Staff\s*PnAdmin/);

  await page.getByRole('link', { name: 'Admin Index Page' }).click();
  await page.getByRole('link', { name: 'Vote nicknames' }).click();
  await page.getByRole('textbox', { name: 'Nickname' }).fill('Reppy');
  await page.getByRole('combobox', { name: 'Counts for' }).fill('PnRe');
  await page.getByRole('option', { name: 'PnRep' }).click();
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByText('"reppy" now counts for PnRep.')).toBeVisible();
  await page.reload();
  const nick = page.getByRole('row', { name: /reppy/ });
  await expect(nick).toContainText('PnRep');
  await nick.getByRole('button', { name: 'Delete reppy' }).click();
  await page.locator('.v-overlay--active').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByText('Deleted "reppy".')).toBeVisible();
  await expect(page.getByRole('row', { name: /reppy/ })).toHaveCount(0);
});

test('a player is refused the admin pages', async ({ page }) => {
  await page.goto('/');
  await logIn(page, 'PnA');
  await expect(page.getByRole('link', { name: 'Admin Pages' })).toHaveCount(0);
  await page.goto('/admin');
  await expect(page.getByText('Access Denied')).toBeVisible();
});
