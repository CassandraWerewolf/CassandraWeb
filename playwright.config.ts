// Browser tests (step 7.0): a real Chromium against a real API and a throwaway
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
    // The mobile app (e2e/mobile), served by the API at /m/, at an iPhone's size.
    // Chromium for now; phase 8.7 adds Safari's engine (WebKit).
    { name: 'mobile', testMatch: 'mobile/**/*.spec.ts', use: { ...devices['iPhone 15'], browserName: 'chromium', defaultBrowserType: 'chromium' } },
  ],
});
