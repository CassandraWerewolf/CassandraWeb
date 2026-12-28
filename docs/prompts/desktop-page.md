# Add or change a desktop page

Copy this into your AI coding tool and fill in the blanks.

---

**Task:** <the page or component, at which address, showing what, for whom>.

**Read first:** `AGENTS.md`, `docs/dev/ui.md`, and `docs/dev/api.md` if it needs a new
endpoint (then also `docs/prompts/add-endpoint.md`).

**Steps:**
1. Start with a mockup: the real page on sample data, for approval, before real data.
2. Find the closest existing page in `web/src/views/` and follow it. Use Vuetify components
   first; tables are `ClassicTable`; edit pop-ups open next to the field (`FieldEditor`).
3. Data comes from shared queries (`shared/src/queries/`), never from `fetch` in the page.
4. The route in `web/src/router.ts` declares `meta: { login: true }` or `meta: { maxLevel }`
   if needed; the page shows the server's refusal messages as they come.
5. Words players see: "Cassandra", "day kill", "dusk", US English.

**Tests:** a component test in `web/test/` with `fakeApi.ts` (loading, empty, refused,
logged out); add the page to `e2e/csp.spec.ts`.

**Done when:** `npm test`, `npm run typecheck` and `npm run e2e` pass, and you have looked at
the page in a browser.
