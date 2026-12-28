// The automod pages on the real API (step 10): a player reaches the templates from the
// footer, makes a template, finds a misspelled placeholder flagged as "must fix", saves
// the rule set and sees it after a reload with its preview filled in; a player is refused
// the admin automod page.
import { expect, test } from '@playwright/test';
import { logIn, USERS } from './helpers';

test('a player makes a template and saves its rule set', async ({ page }) => {
  await page.goto('/');
  await logIn(page, USERS.a);
  await page.getByRole('link', { name: 'Create your own Automod Template' }).click();
  await expect(page.getByRole('heading', { name: 'Automod Templates' })).toBeVisible();

  await page.getByRole('link', { name: 'New template' }).click();
  const editor = page.locator('.v-overlay--active');
  await editor.getByRole('textbox').fill('E2E Village');
  await editor.getByRole('button', { name: 'Make it' }).click();
  await expect(page.getByRole('heading', { name: 'E2E Village' })).toBeVisible();
  await expect(page).toHaveURL(/\/automod\/template\/\d+$/);

  const box = page.getByRole('textbox', { name: 'The rule set, in BBCode' });
  await box.fill('Dusk is at {{dusk}}. Dawn is at {{dawns}}.');
  await page.getByRole('button', { name: 'Save rule set' }).click();
  await expect(page.getByText("{{dawns}} isn't a placeholder: use {{dusk}}, {{dawn}} or {{tiebreaker}}.")).toBeVisible();

  await box.fill('Dusk is at {{dusk}}. Dawn is at {{dawn}}.');
  await page.getByRole('button', { name: 'Save rule set' }).click();
  await expect(page.getByText("{{dawns}} isn't a placeholder")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'The rule set, in BBCode' })).toHaveValue('Dusk is at {{dusk}}. Dawn is at {{dawn}}.');
  await expect(page.locator('.preview')).toContainText('Dusk is at 4:00 PM BGG time. Dawn is at 8:00 AM BGG time.');
});

test('a player is refused the admin automod page', async ({ page }) => {
  await page.goto('/');
  await logIn(page, USERS.a);
  await page.goto('/admin/automod');
  await expect(page.getByText('Access Denied')).toBeVisible();
});
