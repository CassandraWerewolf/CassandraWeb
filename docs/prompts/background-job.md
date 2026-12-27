# Add a background job

Copy this into your AI coding tool and fill in the blanks.

---

**Task:** a job that <does what>, every <how often>.

**Read first:** `AGENTS.md`, `docs/dev/jobs.md`, `docs/dev/database.md`.

**Steps:**
1. Decide where it runs: in each round, in the daily jobs (`server/src/jobs/daily.ts`), or its
   own loop. Prefer an existing loop.
2. Write the work as a function in `server/src/jobs/` that takes its dependencies, so a test
   can give it fakes. It calls stored procedures as the `jobs` account.
3. It must be safe to run twice, and safe if it stops halfway.
4. Anything sent to BGG goes through the outbox (`Bgg_actions`), never straight from the job.
5. Add a one-off command for it in `server/src/jobs/cli.ts`.

**Tests:** unit tests with fakes (no real BGG, no real push service); database tests for its
procedures.

**Done when:** `npm test`, `npm run typecheck` and `npm run test:db -- --local` pass.
