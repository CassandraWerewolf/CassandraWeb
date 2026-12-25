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
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
