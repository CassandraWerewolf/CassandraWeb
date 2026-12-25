// The app updating itself after a deploy (phase 8.5): the built app at /m/, served
// by the API as in production. A "next deploy" is the same worker registered
// under another address, which the browser takes for a new version.
import { expect, test, type Page } from '@playwright/test';
import { DIST_URL } from '../helpers';

/**
 * Opens the login screen under its installed worker, and marks the page so a
 * reload shows (the mark is gone after one).
 *
 * @param page - the browser page
 */
async function installed(page: Page): Promise<void> {
  await page.goto(`${DIST_URL}/m/login`);
  await expect
    .poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state))
    .toBe('activated');
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await page.evaluate(() => {
    const w = window as unknown as { mark: boolean; taken: boolean };
    w.mark = true;
    w.taken = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => (w.taken = true));
  });
}

/**
 * Puts out a "new deploy": the same worker under another address, which the
 * browser installs as a new version, as it would a changed sw.js.
 *
 * @param page - the browser page
 */
async function deploy(page: Page): Promise<void> {
  await page.evaluate(() => navigator.serviceWorker.register('/m/sw.js?next-deploy', { scope: '/m/' }));
}

/** Whether the page still has the mark set by installed() (it hasn't reloaded). */
const marked = (page: Page) => page.evaluate(() => (window as unknown as { mark?: boolean }).mark === true);

test('a new version waits while you type, then the app reloads when you come back to it', async ({ page }) => {
  await installed(page);
  await page.getByLabel('User name').focus();
  await deploy(page);
  await expect.poll(() => page.evaluate(() => (window as unknown as { taken: boolean }).taken)).toBe(true);
  expect(await marked(page)).toBe(true); // typing: no reload

  await page.getByLabel('User name').blur();
  const loaded = page.waitForEvent('load');
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await loaded;
  expect(await marked(page)).toBe(false);
  await expect(page.getByRole('button', { name: /log in/i })).toBeVisible();
});

test('a copy installed before the rebuild is reloaded by the first new worker, once', async ({ page }) => {
  await installed(page);
  // What an old copy left: its page kept in the worker's precache.
  await page.evaluate(async () => {
    const name = (await caches.keys()).find((n) => n.startsWith('workbox-precache'));
    await (await caches.open(name!)).put('/m/index.html?__WB_REVISION__=old', new Response('<!doctype html>'));
  });
  await page.getByLabel('User name').focus(); // the old code has no rule about typing
  const loaded = page.waitForEvent('load');
  await deploy(page);
  await loaded;
  expect(await marked(page)).toBe(false);
  await expect(page.getByRole('button', { name: /log in/i })).toBeVisible();
  // The old page is cleaned up with the old copy, and the takeover's note with it.
  const left = await page.evaluate(async () => {
    const out: string[] = [];
    for (const name of await caches.keys()) {
      if (name === 'cassandra-takeover') out.push(name);
      for (const r of await (await caches.open(name)).keys()) if (r.url.includes('/m/index.html')) out.push(r.url);
    }
    return out;
  });
  expect(left).toEqual([]);
});
