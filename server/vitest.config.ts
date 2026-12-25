// Unit tests: no database (npm test). The database tests have their own
// settings in vitest.db.config.ts.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/unit/**/*.test.ts'],
    // Logins never ask the real Pwned Passwords service (step 7.3).
    env: { CASSY_PWNED_PASSWORDS: 'off' },
  },
});
