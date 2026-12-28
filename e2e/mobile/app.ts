// Where the mobile tests open the app: their project's baseURL (playwright.config.ts),
// http for Chromium and https (run.sh's front) for WebKit.
import { test } from '@playwright/test';
import { DIST_URL } from '../helpers';

/**
 * The app server's address for the running test, with no trailing slash.
 *
 * @returns e.g. `http://localhost:51234`
 */
export function appUrl(): string {
  return (test.info().project.use.baseURL ?? DIST_URL).replace(/\/$/, '');
}
