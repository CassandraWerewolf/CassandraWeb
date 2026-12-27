# Change the mobile app

Copy this into your AI coding tool and fill in the blanks.

---

**Task:** <the screen or behavior to add or change in the app>.

**Read first:** `AGENTS.md`, `docs/dev/ui.md`, `mobile/README.md`.

**Steps:**
1. Start with a mockup for approval: the app has a mock mode with a fake server
   (`mobile/src/mock/`).
2. Screens read stores (`mobile/src/stores/`), which use the shared client and queries; a
   screen never calls the API.
3. Keep the moonlit look: Vuetify components first, red only for "you lead the vote".
4. The app is for players: moderator tools stay on the full site.
5. If the server must change, follow `docs/prompts/add-endpoint.md` with the same permission
   checks as the desktop site.

**Tests:** `mobile/test/` (with `mountApp.ts`), and `e2e/mobile/` for a whole flow. Try it on
a real phone when it touches push notifications, installing, or the keyboard.

**Done when:** `npm test`, `npm run typecheck` and `npm run e2e` pass.
