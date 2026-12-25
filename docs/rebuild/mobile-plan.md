# Phase 8: the mobile app moves to the new API (plan approved 2026-12-25)

Branch `rebuild/mobile` (worktree `~/Projects/CassandraWeb-mobile`, from `rebuild/classic`). Each screen is built only after Todd approves its mockup (step 8.1).

**Todd's answers (2026-12-25), every decision as recommended:**
- **Both server additions:** the room list's last-message preview (read as the viewer, so read windows, hidden messages and aliases apply, with a database test for each) and a `mine` flag on your own tally line. Their own commits on `rebuild/mobile`, merged into classic by the coordinator.
- **Full chat now:** the shared chat store goes into `shared/` in phase 8 (7.5 reuses it), with replies, reactions, edits and threads on the phone.
- **Plain addresses:** `/m/chat/5`, not `/m/#/chat/5`.
- **Both tests:** the installed old-copy update test through the temporary tunnel hostname (the Cloudflare change still needs Todd's OK at the moment it's made), and Playwright WebKit with an iPhone screen.
- **Versions:** the required bumps (vuetify 4.4.2, @pinia/colada 2.0.4 in shared and web too, vue-router 5.7.7, vite 8.4.6, vue-tsc 3.4.4) and the test packages (vitest 5.1.2, @vue/test-utils 2.6.0, happy-dom 21.0.4). TypeScript 7 and fontsource 6 stay out.

## 1. Screens, old endpoints, new endpoints

| Screen | Old call (`werewolf/api/*.php`) | New call (`shared/src/client`) | Notes |
|---|---|---|---|
| Login | `POST login.php`, `GET me.php` | `login()`, `me()` (`POST /api/login`, `GET /api/me`) | New refusals: `bad_credentials`, `blocked`, `throttled` (with `retryAfter`). `Me` gains `level`. |
| Settings drawer: Log out | `POST logout.php` | `logout()` (204) | First `forgetPushDevice(endpoint)` on this phone (Web Push part A rule). |
| Games tab (game cards) | `GET games.php` | `myGames()` (`GET /api/games/mine`) | `action_status` → `orders` (`actionCount`, `orderCount`, `locked`, `alive`); `tally` → `CardTally` (lines with `TallyVote` `voteNumber`, `unvoted`, `nightfall`); `moderators` are `{id, name}`. |
| Games tab: sign-up strip, Sign-ups tab | `GET signups.php` | `signups()` (`GET /api/signups`) | `staleReason` replaces the app's own stale rule (`lib/signups.ts` `isStale`). |
| Chat tab (room list, tab badge) | `GET chat_rooms.php`, `GET chat_updates.php?after=` (polled) | `chatRooms()`, then the live stream | Unread is now `unreadCount` and `threadUnreadCount` from read pointers. `chat_updates.php` is gone: the stream replaces it. |
| Chat room | `GET chat_messages.php?room_id&before`, `GET chat_phases.php`, `PUT chat_read.php`, `POST chat_send.php` | `chatRoomDetail()` (room and members), `chatMessages(room, {before})`, `chatPhases()`, `chatMarkRead(room, upTo)`, `chatPost(room, {text, clientId})` | Read pointer by message id, not time. A post answers `{id}` only: the message itself arrives on the stream (or by refetch while the stream is down). `clientId` makes a retry safe. |
| Order sheet (the composer's action button and the game card chip) | `GET/POST/PUT game_actions.php` | `orderForm()`, `orderHistory()`, `orderSubmit()`, `orderSetLock()` | Order fields renamed (`action`, `target`, `daykillVictim`, `note`, `rooms`, `cancel`); a day kill victim is a target of its own. The answer is ids only: the form, the card and the rooms refresh from the `orders` and `chat` events. |
| Notifications (new) | none | `getPushKey`, `addPushDevice`, `getPushDevices`, `setPushDevice`, `removePushDevice`, `forgetPushDevice`, `testPush`, `setPushMute` | Part D, below. |

**What the new API lacks (server changes, to agree before building):**
1. **Room list previews.** The old list showed each room's last message ("Alice: see you at dusk"). `GET /api/chat/rooms` now gives only `lastMessageId` and `lastMessageAt`. **Required for the list as it looks today:** add `lastMessage` (the same `ChatMessage`, cut to about 120 characters of text, read as you) to `chat_rooms_view`. The desktop chat list (7.5) will likely want it too. Other choice: the list shows only the time, and previews fill in as messages arrive on the stream.
2. **"Your line" on an alias game's card.** The card marks you by name. Under aliases the tally shows aliases, so the app can't find your line. **Recommended:** a `mine: true` flag on your own tally line in `GET /api/games/mine` (only you see it).
3. **The password request link** on the login screen points at the old `signup.php`. It moves to the desktop's password request page when phase 7 builds it (the API is there: `POST /api/password-request`).

Everything else the app does today has a new endpoint. The new chat also sends replies, threads, reactions, edits, hidden messages and mentions, which the app has never shown (section 8).

## 2. Data: the shared client, shared queries and Pinia Colada

- **Workspace.** `mobile/` joins the npm workspaces (the root `package.json` already says "mobile/ joins in phase 8"). Its own `package-lock.json` goes; it depends on `cassy-shared`, `@pinia/colada` and `zod`, at the same versions as `web/`.
- **Removed:**
  - `mobile/src/api/*`: `http.ts`, `types.ts`, `errors.ts`, `source.ts`, `check.ts`, `constants.ts`;
  - `useChatPolling.ts`;
  - the polling parts of the chat store.
  The app's types come from `cassy-shared/api`.
- **Queries** go into `shared/src/queries/queries.ts` so the desktop uses the same ones:
  - `myGamesQuery`, `signupsQuery`;
  - `chatRoomsQuery`, `chatRoomQuery(room)`, `chatPhasesQuery(room)`;
  - `orderFormQuery(game)`, `orderHistoryQuery(game)`;
  - keys under `['game', id]` and `['chat', room]`, so the existing live refresh table covers them.
- **Chat messages** need a store, not a plain query. New lines arrive on the stream and older pages load on scrolling up. This is the "shared chat logic" of phase 7 decision (c): message lists, sending with `clientId` and retry, read pointers, thread lists, mentions.
  - Recommended: write it once in `shared/src/chat/` (framework-light Pinia store factories) in phase 8. The desktop chat (7.5) then uses it with its own look.
  - Other choice: wait for 7.5 and build mobile chat after it.
- **The live store** (`web/src/stores/live.ts`) moves to `shared/` as well, so both apps open the stream and dispatch events the same way. The web app's copy becomes a thin wrapper, with no change in behavior.
- **Stores that stay in the app** hold UI state only: sign-up filters (kept per phone in localStorage), the room on screen, and the time-zone and clock settings (per phone).
- **Mock mode** (`npm run dev`) stays, for design work and mockups. It becomes a fake `fetch` behind the shared client, serving the new JSON shapes, instead of a second API module. The tests use the same fake.

## 3. The live stream replaces the timers

- One stream per app: `openLive`, with the room on screen passed as `room`.
  - `chat`, `read` and `typing` events go to the chat store.
  - `game`, `orders`, `rooms`, `reset` and `login` refresh queries through `refreshesFor`.
  - So the game cards, the sign-ups, the order sheet and the unread badge follow the stream, with no pull to refresh needed (it stays as a gesture).
- **Todd's rule: a timed refetch only while the stream is down.**
  - `openLive` gains an `onStatus(up)` option (a small shared change; the desktop can use it too). Down: an error until the next `hello`, or the phone offline. Up: `hello`.
  - While down, every 15 seconds the queries on screen refetch, and so do the open room's newest messages. It stops at the next `hello`. The stream resumes from its last event id, and a `reset` refreshes everything.
- **Coming back to the app.** iPhone suspends a Home Screen app and its stream.
  - On returning to the app, if the stream isn't open, it reopens at once and the screen refetches once.
  - That is a one-off on return, not a timer, as `useAutoRefresh` does today.
- **A quiet "reconnecting" mark** in the header while the stream is down (in the mockup), so a player knows the screen may be behind.

## 4. Login

- `meQuery` from `shared/src/queries`: the router guard waits for it, as today's `session.ensure()` does.
- `login()` and `logout()` come from the shared client. `onLoginEnded` (expired, logged out elsewhere, blocked) sends the app to the login screen with the API's message.
- A `login` event on the stream refreshes `me`. If someone else is now logged in, the stream reopens for them, and the app reloads as logout does today, so nothing of the last player stays in memory on a shared phone.
- The throttled message shows its wait ("Too many tries. Try again in 2 minutes.").

## 5. Installed copies update themselves

**Today's copy is stuck by design.**
- It uses `registerType: 'prompt'`, so a new service worker waits until the player taps "Reload".
- Meanwhile its old code would call `/api/*.php`. Those now answer the API's JSON 404, with no "please update" (Todd: no old URLs).

**The new build:**
1. `registerType: 'autoUpdate'`: the new worker takes over at once (`skipWaiting`, `clientsClaim`).
2. **The first new worker reloads the old app.** Its `activate` step reloads every open window of the app (`clients.matchAll` → `client.navigate(client.url)`). The old copy's code never listens for a takeover in prompt mode, so it can't reload itself.
3. **Checked on every launch and return.**
   - Infra already serves `sw.js` and the manifest with `no-cache` (`rebuild/infra` `server/src/web/site.ts`), so every navigation checks.
   - The app also calls `registration.update()` whenever it comes back to the screen, because iPhone often resumes a Home Screen app without a fresh page load.
4. **Later updates don't interrupt typing.**
   - A new version reloads the app only when nothing is being typed and no sheet is open. Otherwise it waits until the app is next brought back.
   - Chat drafts are kept per room in sessionStorage either way.
5. **Addresses move from `/m/#/chat/5` to `/m/chat/5`.**
   - The push sender already links to `/m/chat/<room>?thread=<id>` (`server/src/jobs/push.ts`).
   - Infra already serves the app's page for any path under `/m/`.
   - Old `#/` bookmarks just open the Games tab.
6. **The page and its security header.**
   - The app's `index.html` gets the `__CSP_NONCE__` meta, and Vuetify gets the nonce, as on the desktop.
   - Recommended: the worker fetches the page from the network first (fresh nonce) and uses its cached copy only offline. A precached page would replay one nonce for as long as that version lives.

**Test on the VM with an installed old copy (needs Todd's OK; a VM change):**
1. Serve today's `/m/` build at a temporary https address. An iPhone installs a Home Screen app only from a trusted https site, so this is the temporary Cloudflare tunnel hostname already approved for Web Push testing (decision d).
2. Install it on Todd's iPhone.
3. Switch that address to the new API and build, then open the installed app.
4. Pass: it shows the new version within one launch, with no error screen and no "Reload" prompt.
5. The same check in desktop Chrome, and with Playwright: `e2e/serve-dist.ts` serves the old build, then the new one.

## 6. Web Push part D and the Notifications page

- **Order:** after desktop part C (step 7.5). C writes the notification and click handler once (`web/public/push/sw.js`). The app's worker imports the same handler (`workbox.importScripts`), so the two can't drift. A click opens `/m/chat/<room>` (only our own paths).
- **Settings drawer → Notifications**, a new screen on the same API as the desktop:
  - "Notifications on this phone": iPhone asks permission only after this tap;
  - the four switches for this phone (New messages, Mentions and thread replies, Dusk reminder, Dawn reminder);
  - your other devices, each changeable or removable, with "this phone" marked;
  - "Send a test".
- **Mute a game:** from the chat room's menu.
- **Opened in Safari rather than from the Home Screen:** the screen says notifications need the Home Screen app (iOS 16.4 or later) and shows how to add it.
- **Logging out:** this phone stops getting notifications first.

## 7. Tests and click-through

- **Unit and component tests** (new for the app): Vitest, `@vue/test-utils` and `happy-dom`, as `web/` has them.
  - Each screen's states: loading, empty, refused, logged out.
  - The chat store: stream lines, paging, `clientId` retry, read pointers.
  - The stream-down timer: starts on an error, stops on `hello`.
  - The order sheet's fields.
  - The update rule: no reload while typing.
  - The Notifications screen, with a fake `pushManager`.
- **Shared code** (queries, live store, chat store) is tested once in `shared/` and used by both apps.
- **Browser tests (Playwright).** Recommended: a mobile project on WebKit with an iPhone screen. It downloads WebKit once, about 100 MB.
  - Log in.
  - Post a line in one window and see it in another.
  - Give and lock an order.
  - The old-copy update test.
- **Click-through on Todd's iPhone,** from the Home Screen at the tunnel address:
  1. Log in; the Games tab shows your games and today's tally.
  2. A vote counted on BGG updates the card without touching the screen.
  3. Open a room: it opens at the first unread line; post a line; see it on the desktop at once.
  4. Reply, react, and edit within 5 minutes; open a thread.
  5. Give an order, cancel it, lock and unlock.
  6. Turn on airplane mode for a minute and turn it off: the screen catches up.
  7. Close the app, get a message from the desktop: a notification after 2 minutes; tapping it opens the room.
  8. Turn a kind off, mute a game, send a test.
  9. Log out: the login screen, and no more notifications.
  10. The installed-old-copy update (section 5).

## 8. Screens that change how they look (a mockup of each first)

Each mockup is a real page in mock mode on the new shapes, served on the LAN for Todd (`http://192.168.92.27:5181/m/`, beside the desktop's 5180). Moonlit look and pill tabs as today, US English, "Cassandra" and "day kill".

1. **Chat room** (largest):
   - replies (the quoted line above), reactions under a line, "edited", a hidden-message placeholder for editors, highlighted mentions;
   - "N replies" opening a **thread screen** (new), and a typing line;
   - a long press for Reply, React and Edit;
   - Underline joins the format pill (Todd's 2026-12-13 to-do).
   **Decision:** show these in phase 8 (recommended: players on the desktop will use them, and the phone would otherwise show replies without their context), or only the reading side now.
2. **Chat list:** thread unread counts beside room unread counts; the preview line (gap 1).
3. **Game card:** the same look on the new tally; a "your line" mark under aliases (gap 2).
4. **Order sheet:** the day kill victim as its own choice, the note field, and history from the new shape.
5. **Notifications screen** and its drawer entry (new).
6. **Header:** the "reconnecting" mark (section 3).
7. **Login:** the throttled message and the new password link.

Unchanged in look: the Sign-ups tab and its filters, the pill tabs and badge, the time settings.

## Versions (registry, 2026-12-25)

- **Required, to share one lockfile with `web/`:** `vue` 3.5.48, `vuetify` 4.4.2 (app has 4.4.1), `pinia` 4.1.1, `@pinia/colada` 2.0.4 (shared and web have 2.0.3; bump all), `vue-router` 5.7.7, `vite` 8.4.6, `vue-tsc` 3.4.4, `zod` 4.6.7, `vite-plugin-pwa` 2.0.0, `workbox-window` 7.4.1.
- **Recommended, new for tests:** `vitest` 5.1.2, `@vue/test-utils` 2.6.0, `happy-dom` 21.0.4.
- **Left for a separate decision:**
  - `typescript` 7.1.2: the workspace is on 6.0.3, and `vue-tsc` support for 7 needs checking.
  - `@fontsource-variable/inter` and `fraunces` 6.0.0 (major updates; the app has 5.3.2): check that the fonts look the same.

## Steps and order

| Step | What | Depends on |
|---|---|---|
| 8.0 | Workspace, versions, path addresses, nonce, the mock as a fake `fetch` | none |
| 8.1 | Mockups of the 7 screens; Todd approves | 8.0 |
| 8.2 | Shared queries and live store; login, games, sign-ups, orders on the new API | 8.1; gaps 1 and 2 agreed |
| 8.3 | Shared chat store; chat list, room and thread screens on the stream | 8.1 (and 7.5, if Todd prefers to wait) |
| 8.4 | Stream-down timer, return refresh, "reconnecting" mark | 8.2 |
| 8.5 | Self-update; the old-copy test (Todd's OK for the tunnel) | 8.2 |
| 8.6 | Web Push part D, Notifications screen, mute | desktop part C (7.5) |
| 8.7 | Tests, Playwright, iPhone click-through | all |
