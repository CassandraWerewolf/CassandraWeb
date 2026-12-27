# Change the database

Copy this into your AI coding tool and fill in the blanks.

---

**Task:** <the table, column, view or trigger to add or change, and why>.

**Read first:** `AGENTS.md`, `docs/dev/database.md`, `docs/dev/testing.md`.

**Steps:**
1. Write a migration in `sql/migrations/`, numbered after the newest, and its rollback file.
   Foreign keys on every real relationship; typed dates and times, never text; strict mode.
2. Make the same change in `sql/werewolf_schema.sql` (or `sql/werewolf_routines.sql`), so a
   fresh database gets it too. Give new tables and columns a `COMMENT`.
3. A new table needs a line in `server/src/erd/areas.ts`; then run `npm run erd`.
4. Update the stored procedures that read or write it (`sql/procedures/`), and the zod shapes
   of their results.
5. Run the migration and its rollback on a throwaway copy of the data first, and check that
   the rollback gives back what was there.

**Tests:** database tests for each procedure you changed, with test data in
`server/test/fixtures/fixtures.sql` in an id range of its own.

**Done when:** `npm test`, `npm run typecheck` and `npm run test:db -- --local` pass, and
`npm run erd` changes nothing more.
