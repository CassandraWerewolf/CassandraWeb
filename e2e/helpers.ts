// Shared steps for the browser tests. The users are fixtures.sql's step 7.0
// users; e2e/run.sh gives them this run's password (E2E_PASSWORD).
import { expect, type Page } from '@playwright/test';

/** This run's password for the test users (empty when unset). */
export const PASSWORD = process.env.E2E_PASSWORD ?? '';
/** The built site, served by the API as in production (e2e/run.sh starts it with CASSY_WEB_DIST). */
export const DIST_URL = process.env.E2E_DIST_URL ?? 'http://localhost:3199';
/** The test users' names: two players and a moderator. */
export const USERS = { a: 'PnA', b: 'PnB', mod: 'PnMod' } as const;

/**
 * Logs in through the menu's Log In link and the login dialog, on the page that's open.
 *
 * @param page - the browser page
 * @param name - the test user's name
 */
export async function logIn(page: Page, name: string): Promise<void> {
  await page.getByText('Log In', { exact: true }).click();
  await fillLogin(page, name);
}

/**
 * Fills the open login dialog and sends it, then waits for the welcome line.
 * The dialog clears its password as it opens, which can land just after a fast
 * fill, so both fields are filled again until they hold what was typed.
 *
 * @param page - the browser page with the login dialog open
 * @param name - the user name to log in as
 */
export async function fillLogin(page: Page, name: string): Promise<void> {
  const user = page.locator('input[name="username"]');
  const password = page.locator('input[name="password"]');
  await expect(async () => {
    await user.fill(name);
    await password.fill(PASSWORD);
    await expect(user).toHaveValue(name, { timeout: 200 });
    await expect(password).toHaveValue(PASSWORD, { timeout: 200 });
  }).toPass();
  await password.press('Enter');
  await expect(page.getByText(`Welcome, ${name}`)).toBeVisible();
}

/** A non-GET call as the logged-in browser (the API's CSRF rule wants this header). */
export const ACTION_HEADERS = { 'x-cassy-request': '1' };
