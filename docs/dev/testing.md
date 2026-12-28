# Testing

Which suite proves what, and where a new test goes. Run everything from the repo root.

| Suite | Command | Needs | Proves |
|---|---|---|---|
| Lint | `npm run lint` (first step of `npm test`) | nothing | Doc comments are there; no SQL or `mysql2` outside `server/src/db/` |
| Types | `npm run typecheck` | nothing | Every workspace compiles, against the shared shapes |
| Unit | `npm test` | nothing | Server rules, routes with fake dependencies, web and mobile components on a fake API |
| Database | `npm run test:db -- --local` | Docker | Every stored procedure and every API route against a real MariaDB with the test data |
| Browser | `npm run e2e` | Docker; `npx playwright install chromium webkit` once | Real pages, real API, real database: logins, live chat in two browsers, no CSP breach |

CI (`.github/workflows/rebuild.yml`) runs types, unit and database tests on every push and pull
request; the security workflow runs CodeQL, Trivy, gitleaks and the dependency audit. Run the
browser tests yourself before a pull request that changes a page.

## Where a new test goes

| You changed… | Add or change |
|---|---|
| A stored procedure | `server/test/db/<routine>.test.ts`: each rule, each refusal, and who may call it |
| A procedure's `Access:` line | Nothing: `server/test/db/access.test.ts` checks every account against every header |
| An API route | Unit: `server/test/unit/` (401 when logged out, 400 on a bad body). Database: `server/test/db/api-<group>.test.ts`, the permission matrix through real logins |
| A refusal code | Its row in `server/src/api/refusals.ts`; a unit test fails while a `SIGNAL` code is missing |
| Server logic with no database | `server/test/unit/<area>.test.ts` |
| A desktop page or component | `web/test/<page>.test.ts` with `fakeApi.ts`: loading, empty, refused, logged out |
| A mobile screen or store | `mobile/test/` with `mountApp.ts` |
| A whole flow across pages | `e2e/<area>.spec.ts`, and new pages go in `e2e/csp.spec.ts` |

## The permission matrix

Every endpoint is called as each kind of viewer and its status checked: logged out, blocked, a
player from outside the game, the seat's player, a replaced player, a hidden member, a moderator,
staff and an admin. Secrets (roles, aliases, hidden text) are checked per viewer and per game
state (Sign-up, In Progress, Finished, Canceled, a sub-thread).

## Test data

- `server/test/fixtures/fixtures.sql` holds made-up users and games. Give each feature its own id
  range (noted in the file) and dates relative to `NOW()`, so results don't age.
- Tests that need the test data or change data use `it.runIf(withFixtures)`.
- The setup refuses to run the data-changing tests on a database without the
  `Test_fixture_marker` table, so they can't touch real data.
- Real user data never goes in the repo or in a test.

## Proving a test works

For a rule that matters, break it on purpose (comment out the check) and see the test fail,
then put it back. A test that passes on broken code proves nothing.

## Other database test modes

`npm run test:db` without `--local` runs the same tests on a shared test server over SSH
(`CASSY_TEST_VM`); `-- --real` runs only the read-only tests there on real data. Both are
described in [database.md](database.md), "Tests".
