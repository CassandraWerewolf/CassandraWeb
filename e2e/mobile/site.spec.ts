// The Full site tab (mobile/src/views/SiteView.vue): the built main site in the
// app's frame, under production's page policy (frame-ancestors 'self'), with the
// app's swipe and pull to refresh passed on from inside the frame
// (composables/useFrameRelay.ts). The Cassandra bar shows on every tab but the
// full site's. Touches are real touch events (Chrome's
// DevTools protocol), as a finger sends them: Playwright's mouse would drag links.
import { expect, test, type CDPSession, type Frame, type Page } from '@playwright/test';
import { PASSWORD } from '../helpers';
import { appUrl } from './app';

/**
 * Moves one finger from one point to another in steps, then lifts it.
 *
 * @param cdp - the page's DevTools session
 * @param page - the browser page (for the pauses between steps)
 * @param from - where the finger comes down
 * @param to - where it lifts
 */
async function drag(cdp: CDPSession, page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  const steps = 14;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
  for (let i = 1; i <= steps; i++) {
    const at = { x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [at] });
    await page.waitForTimeout(16);
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/**
 * The frame's page, once the site has drawn its menu.
 *
 * @param page - the browser page
 * @returns the frame
 */
async function siteFrame(page: Page): Promise<Frame> {
  await expect(page.frameLocator('iframe.frame').getByText('Cassandra Home').first()).toBeVisible();
  const frame = page.frames().find((f) => f !== page.mainFrame());
  if (!frame) throw new Error('no frame');
  return frame;
}

test('the full site: opened by a swipe, swiped back, a wide table first, pulled to reload', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', "touch is driven through Chromium's DevTools protocol");
  await page.goto(`${appUrl()}/m/login`);
  await page.getByLabel('User name').fill('Mb Ann');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: /log in/i }).click();
  await expect(page).toHaveURL(`${appUrl()}/m/`);
  // Not loaded until first shown.
  await expect(page.locator('iframe')).toHaveCount(0);

  const cdp = await page.context().newCDPSession(page);
  const { width } = page.viewportSize()!;
  await page.getByRole('button', { name: 'Sign-ups' }).click();
  await expect(page).toHaveURL(`${appUrl()}/m/signups`);
  const bar = page.locator('header.app-bar');
  await expect(bar).toBeVisible();

  // Let go early: the page springs back to Sign-ups, and the bar stays.
  await drag(cdp, page, { x: width - 60, y: 400 }, { x: width - 120, y: 401 });
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(`${appUrl()}/m/signups`);
  await expect(bar).toBeVisible();
  await expect(bar).toHaveCSS('opacity', '1');

  // Swipe left from Sign-ups: the full site, on its front page, framed by the policy's leave.
  await drag(cdp, page, { x: width - 60, y: 400 }, { x: 60, y: 402 });
  await expect(page).toHaveURL(`${appUrl()}/m/site`);
  // No Cassandra bar here: the frame starts at the top of the screen.
  await expect(bar).toBeHidden();
  expect(await page.locator('iframe.frame').evaluate((f) => f.getBoundingClientRect().top)).toBeLessThan(5);
  const frame = await siteFrame(page);
  expect(new URL(frame.url()).pathname).toBe('/');
  // The site knows it's in the app: no "new mobile experience" banner.
  await expect(page.frameLocator('iframe.frame').getByText(/new mobile experience/)).toHaveCount(0);

  // From the browser's edge, a swipe is the browser's (Back): nothing changes.
  await drag(cdp, page, { x: 6, y: 400 }, { x: width - 80, y: 402 });
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(`${appUrl()}/m/site`);

  // Swipe right inside the site: back to Sign-ups, and its bar.
  await drag(cdp, page, { x: 60, y: 400 }, { x: width - 60, y: 402 });
  await expect(page).toHaveURL(`${appUrl()}/m/signups`);
  await expect(bar).toBeVisible();

  // The globe: the site again, where it was, with no bar.
  await page.getByRole('button', { name: 'Full site' }).click();
  await expect(page).toHaveURL(`${appUrl()}/m/site`);
  await expect(bar).toBeHidden();

  // A wide table scrolled sideways: a right swipe scrolls it; at its left end, it goes back.
  await frame.evaluate(() => {
    const box = document.createElement('div');
    box.id = 'wide';
    Object.assign(box.style, { position: 'fixed', top: '250px', left: '0', width: '100%', height: '150px', overflowX: 'auto', zIndex: '9999', background: '#ccd' });
    const inner = document.createElement('div');
    Object.assign(inner.style, { width: '1400px', height: '130px' });
    box.appendChild(inner);
    document.body.appendChild(box);
    box.scrollLeft = 250;
  });
  const top = await page.locator('iframe.frame').evaluate((f) => f.getBoundingClientRect().top);
  const onTable = top + 320;
  await drag(cdp, page, { x: 80, y: onTable }, { x: 260, y: onTable + 2 });
  await page.waitForTimeout(500);
  await expect(page).toHaveURL(`${appUrl()}/m/site`);
  expect(await frame.evaluate(() => document.getElementById('wide')!.scrollLeft)).toBeLessThan(250);
  await frame.evaluate(() => (document.getElementById('wide')!.scrollLeft = 0));
  await drag(cdp, page, { x: 80, y: onTable }, { x: width - 60, y: onTable + 2 });
  await expect(page).toHaveURL(`${appUrl()}/m/signups`);
  await page.getByRole('button', { name: 'Full site' }).click();
  await expect(page).toHaveURL(`${appUrl()}/m/site`);

  // Pulled down at the top: the frame loads again (the mark set on its window is gone).
  await frame.evaluate(() => {
    document.getElementById('wide')?.remove();
    window.scrollTo(0, 0);
    (window as unknown as { mark?: number }).mark = 1;
  });
  await drag(cdp, page, { x: 200, y: top + 60 }, { x: 201, y: top + 260 });
  await expect.poll(async () => (await siteFrame(page)).evaluate(() => (window as unknown as { mark?: number }).mark)).toBeUndefined();
});

test('"Open the full site" stays in the app from the login screen (logged out); Settings has no such row (the pill opens it)', async ({ page }) => {
  await page.goto(`${appUrl()}/m/login`);
  await page.getByRole('link', { name: 'Open the full site' }).click();
  await expect(page).toHaveURL(`${appUrl()}/m/site`); // the app's tab, open to the logged out
  await expect(page.frameLocator('iframe.frame').getByText('Cassandra Home').first()).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(`${appUrl()}/m/login`);

  await page.getByLabel('User name').fill('Mb Ann');
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: /log in/i }).click();
  await expect(page).toHaveURL(`${appUrl()}/m/`);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const settings = page.getByRole('navigation', { name: 'Settings' });
  await expect(settings.getByText('Notifications', { exact: true })).toBeVisible();
  await expect(settings.getByText('Open the full site', { exact: true })).toHaveCount(0); // Todd, 2026-12-26
});
