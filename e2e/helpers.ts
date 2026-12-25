// Shared steps for the browser tests. The users are fixtures.sql's step 7.0
// users; e2e/run.sh gives them this run's password (E2E_PASSWORD).
import { expect, type Page } from '@playwright/test';

/** This run's password for the test users (empty when unset). */
export const PASSWORD = process.env.E2E_PASSWORD ?? '';
/** The built site, served by the API as in production (e2e/run.sh starts it with CASSY_WEB_DIST). */
export const DIST_URL = process.env.E2E_DIST_URL ?? 'http://localhost:3199';
/** The two test users' names. */
export const USERS = { a: 'PnA', b: 'PnB' } as const;

/**
 * Logs in through the menu's Log In link and the login dialog, on the page that's open.
 *
 * @param page - the browser page
 * @param name - the test user's name
 */
export async function logIn(page: Page, name: string): Promise<void> {
  await page.getByText('Log In', { exact: true }).click();
  await page.locator('input[name="username"]').fill(name);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('input[name="password"]').press('Enter');
  await expect(page.getByText(`Welcome, ${name}`)).toBeVisible();
}

/** A non-GET call as the logged-in browser (the API's CSRF rule wants this header). */
export const ACTION_HEADERS = { 'x-cassy-request': '1' };
