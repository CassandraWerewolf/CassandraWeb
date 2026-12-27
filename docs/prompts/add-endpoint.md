# Add or change an API endpoint

Copy this into your AI coding tool and fill in the blanks.

---

**Task:** add (or change) the endpoint `<METHOD> /api/<path>` so that <what it does, and for whom>.

**Read first:** `AGENTS.md`, `docs/dev/api.md`, `docs/dev/database.md`.

**Steps:**
1. Find the nearest existing endpoint in `server/src/api/routes/` and follow its pattern.
2. Shapes: add the request and answer shapes to `shared/src/api/<group>.ts` (zod, camelCase,
   with TSDoc), and a typed call to `shared/src/client/<group>.ts`.
3. Database: if no stored procedure does the work, write one (one file in
   `sql/procedures/<group>/`, header with `Access:`, `COMMENT`). Game and room rules go in the
   procedure too, not only in Node.
4. Route: declare who may call it (`login`, `maxLevel` or `public`), check the request with its
   shape, call the rules function, send the answer through `answer(shape, value)`.
5. Each new refusal code gets a status and a player-facing message in
   `server/src/api/refusals.ts`.
6. Run `npm run openapi` to update `docs/api/openapi.json`.

**Tests:** a unit test (401 logged out, 400 on a bad body) and a database test with the
permission matrix: every kind of viewer, and what each one gets.

**Done when:** `npm test`, `npm run typecheck` and `npm run test:db -- --local` pass, and the
answer never carries a field the viewer may not see.
