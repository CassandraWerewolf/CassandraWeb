// Unit tests: no database (npm test). The database tests have their own
// settings in vitest.db.config.ts.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/unit/**/*.test.ts'],
  },
});
