// Notifications in the app (phase 8.6): the app's worker carries the site's push
// worker (web/public/push/sw.js, imported), so a push shows Cassandra's notification;
// and a tapped notification's message opens its place, a thread included. A real
// push service and a real tap can't run here: Chromium's DevTools protocol delivers
// the push, and the page is handed the worker's message as the worker sends it.
import { expect, test, type Page } from '@playwright/test';
import { PASSWORD } from '../helpers';
import { appUrl } from './app';

/**
 * Logs in as Mb Ann on the app's login screen and waits for the Games tab.
 *
 * @param page - the browser page
 */
async function logIn(page: Page): Promise<void> {
  await page.goto(`${appUrl()}/m/login`);
  await page.getByLabel('User name').fill('Mb Ann');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: /log in/i }).click();
  await expect(page).toHaveURL(`${appUrl()}/m/`);
}

// Chromium here is the full one in its new headless mode: the lighter headless shell refuses notifications.
test.use({ channel: async ({ browserName }, use) => use(browserName === 'chromium' ? 'chromium' : undefined) });

test("a push shows Cassandra's notification, through the app's own worker", async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', "the push is delivered through Chromium's DevTools protocol");
  await context.grantPermissions(['notifications']);
  await page.goto(`${appUrl()}/m/login`);
  await expect
    .poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state))
    .toBe('activated');

  const cdp = await context.newCDPSession(page);
  const registrations: { registrationId: string; scopeURL: string }[] = [];
  cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => registrations.push(...e.registrations));
  await cdp.send('ServiceWorker.enable');
  await expect.poll(() => registrations.find((r) => r.scopeURL.endsWith('/m/'))).toBeTruthy();
  const reg = registrations.find((r) => r.scopeURL.endsWith('/m/'))!;
  const payload = { title: 'Cassandra', body: 'New messages in Tiny Town', path: '/m/chat/400001?thread=7', tag: 'room-400001' };
  await cdp.send('ServiceWorker.deliverPushMessage', { origin: appUrl(), registrationId: reg.registrationId, data: JSON.stringify(payload) });

  await expect
    .poll(() =>
      page.evaluate(async () =>
        (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({ title: n.title, body: n.body, tag: n.tag, data: n.data as unknown })),
      ),
    )
    .toEqual([{ title: 'Cassandra', body: 'New messages in Tiny Town', tag: 'room-400001', data: { path: '/m/chat/400001?thread=7' } }]);
});

test("a tapped notification's message opens its room, or its thread", async ({ page }) => {
  await logIn(page);
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state)).toBe('activated');
  // What the push worker posts to an open app after a tap (web/public/push/sw.js).
  const tap = (path: string) =>
    page.evaluate((p) => navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { type: 'cassy-push-open', path: p } })), path);

  await tap('/m/chat/400001');
  await expect(page).toHaveURL(`${appUrl()}/m/chat/400001`);
  await tap('/game/1'); // the site's, not the app's: ignored
  await expect(page).toHaveURL(`${appUrl()}/m/chat/400001`);
  await tap('/m/chat/400001?thread=12345');
  await expect(page).toHaveURL(`${appUrl()}/m/chat/400001/thread/12345`);
});
