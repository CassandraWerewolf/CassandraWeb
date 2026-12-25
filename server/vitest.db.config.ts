// Database tests (docs/rebuild/procedures.md, "Tests"). They need a database
// prepared by scripts/test-db-vm.sh or the CI job: see test/db/setup.ts.
// Files run one at a time, since they share one database.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/db/**/*.test.ts'],
    globalSetup: ['test/db/setup.ts'],
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    // Logins never ask the real Pwned Passwords service (step 7.3).
    env: { CASSY_PWNED_PASSWORDS: 'off' },
  },
});
