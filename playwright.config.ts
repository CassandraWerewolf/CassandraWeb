// Browser tests (step 7.0): real browsers against a real API and a throwaway
// database with the test data. Run them with `npm run e2e` (e2e/run.sh starts
// and removes everything); this file only says where the servers are.
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_WEB_URL ?? 'http://localhost:5199',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', testIgnore: 'mobile/**', use: { ...devices['Desktop Chrome'] } },
    // The mobile app (e2e/mobile), served by the API at /m/, at an iPhone's size:
    // in Chromium, and in Safari's engine (WebKit, as on an iPhone). Tests that
    // drive touch through Chromium's DevTools protocol run in Chromium only.
    // Each opens the app at its baseURL (e2e/mobile/app.ts); WebKit's goes through
    // run.sh's https front, as WebKit keeps the __Host- login cookie only from https.
    {
      name: 'mobile',
      testMatch: 'mobile/**/*.spec.ts',
      use: { ...devices['iPhone 15'], browserName: 'chromium', defaultBrowserType: 'chromium', baseURL: process.env.E2E_DIST_URL ?? 'http://localhost:3199' },
    },
    {
      name: 'mobile-webkit',
      testMatch: 'mobile/**/*.spec.ts',
      use: { ...devices['iPhone 15'], baseURL: process.env.E2E_DIST_TLS_URL ?? 'https://localhost:3198', ignoreHTTPSErrors: true },
    },
  ],
});
