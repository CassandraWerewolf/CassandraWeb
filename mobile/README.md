# Cassandra Mobile

A mobile-first front end for Cassandra Werewolf, built with Vue 3, Vuetify 4, Pinia and Vue Router.
It answers one question: **what needs me right now?**

> **Status: phase 8 of the main-site rebuild** (`docs/rebuild/mobile-plan.md`). The app is moving
> to the new TypeScript API (`server/`) and the code shared with the desktop site (`shared/`, the
> `cassy-shared` package): its zod shapes, API client, Pinia Colada queries and live stream.
> Steps 8.0 (foundation), 8.1 (mockups on fake data), 8.2 (login, games, sign-ups and orders on the real API)
> and 8.3 (the shared chat store) are done.

## What it does

- **Games tab:** your active games, ordered by the next deadline (dusk by day, dawn by night).
  - **Headline:** says what matters most right now ("On the block in 2 games", "Next dusk in 5h 11m").
  - **Countdown:** each game shows a live countdown to dusk.
  - **Red** means you lead the vote. This uses the game's tiebreaker (LHLV or LHV). If no tiebreaker is set, any tie for the lead counts.
  - **Amber** means dusk is under an hour away, or you're tied but the tiebreaker saves you.
  - **Tally:** up to 5 players with votes, in the tally page's order (ties in tiebreak order). Your row is added if you're outside the top 5, or shown as "You 0". Nightfall-locked votes still count: they fill the bar from the left, darker and outlined, and a key appears only when a card shows both kinds.
  - **Alias games:** your own line is the one the server marks `mine`, shown as "You · <alias>".
  - **Tapping a card** opens the BGG thread at your first unread post (`/thread/<id>/new`).
  - **Chip on each card:** your orders' status. Tap it to give, cancel or lock orders: a target, or
    today's day kill victim, and a note. A seat with no actions has no chip.
- **Chat tab:** rooms grouped by game, with unread rooms first, each with its last message. The tab's badge counts
  rooms with unread messages; a second count marks unread thread replies.
  - **Inside a room:** messenger-style bubbles in each player's color, with aliases in alias rooms.
    Each run of messages shows the poster's BGG avatar, or their colored initial when they have none.
    Under an alias, or for a hidden member, it's always the initial: a picture would show who it is.
  - **Day and Night labels** (☀ Day 3, ☾ Night 3) mark where each phase of the game began, from
    `Game_day_log` (`/api/chat_phases.php`).
  - **Swipe left** to see every message's time, as on Instagram. **Swipe right** to go back to the rooms.
  - **Opening a room:** the first unread message is at the top of the screen, under a "New messages" line. New messages glow moon silver and fade once they've been on screen.
  - **Scrolling up** loads older messages, 100 at a time, back to "Start of chat".
  - **Formatting:** highlight text for the Bold / Italics / Underline / Strikethrough pill, or type `**bold**`, `*italic*`, `__underline__`, `~~strike~~`.
  - **Locked rooms and post limits** are shown in place of the typing box, or above it. A post limit counts down with each post, and at 0 the room (or your place in it) locks.
  - **Replies, reactions, edits and threads:** press and hold a message for Reply, Reply in thread, the quick
    reactions, Copy, and Edit (your own, within 5 minutes; "edited" opens the earlier versions). A reply shows the
    line it answers; "N replies" opens the thread on its own screen (`/m/chat/<room>/thread/<first message>`).
    Messages that mention you are edged in moonlight. Moderators see hidden messages marked; players see a placeholder.
  - **Typing:** "Howl is typing…" at the foot of the room.
  - **Bell:** mute the room's game on all your devices.
  - **⚡ button:** opens game actions. Orders can be posted, in bold, to the rooms you tick. Only "Mod chat -" rooms are ticked by default, as on the full site.
- **Sign-ups tab:** games open for sign-up, each with a seat meter.
  - **Filters** (on the page, and next to "Open for sign-up" on Home): complexity, **Hide stale games**
    (on by default; the same rule as the site's front page and the stale-games job), and sort by soonest
    start or fewest seats left. A dot on the button shows when filters differ from the defaults.
  - Dates, dusk and dawn follow the time setting (below), with the zone named.
- **Swipe sideways** between the tabs (Games → Chat → Sign-ups → Full site): the next tab slides in with your finger.
  There's no wrapping; the ends give a small stretch. In a browser tab, a swipe that starts at the very edge
  of the screen is left to the browser (its Back and Forward).
- **Settings** (☰ at the right of every page header): Theme (Light · Same as phone · Dark), Show times in
  (BGG time, i.e. Central · My time), Clock (12-hour · 24-hour), Notifications, Open the full site, and Log out. Kept per
  device in localStorage (`lib/settings.ts`). A sign-up's start date always stays the BGG day.
- **Notifications** (Settings → Notifications, `/m/settings/notifications`): turn them on for this phone (it asks
  permission only after the tap), four switches (New messages, Mentions and thread replies, Dusk reminder, Dawn
  reminder), your other devices, Send a test, and your muted games. In a Safari tab on an iPhone it explains adding
  the Home Screen app instead (iOS 16.4 or later). A notification names only the game. Logging out turns this phone off first.
  The app's worker imports the site's push worker (`/push/sw.js`, from `web/public/push/sw.js`), which shows each
  notification and, on a tap, brings the app forward with a message naming the place (`lib/pushOpen.ts` opens it:
  `/m/chat/<room>`, or its thread with `?thread=<first message>`). `npm run dev` has no worker: to try notifications on
  a Mac, build the app and serve it over plain http on localhost, where Chrome allows a worker:
  `npx vite build --outDir <folder>`, then `CASSY_API_URL=http://127.0.0.1:3101 npx vite preview --mode api --outDir <folder> --port 5184`.
- **Reconnecting:** while the live stream is down, the header says "Reconnecting", and the screen reloads every
  15 seconds until the stream is back (`composables/useAutoRefresh.ts`; no timer while it's up). Coming back to the
  app with the stream down reconnects it at once and reloads the screen.
- **Bottom sheets** (filters, game actions) close with a swipe down (`AppSheet`, `useSheetSwipe`).
- **Full site tab** (the globe, furthest right, `/m/site`, `views/SiteView.vue`): the main site itself, in a frame
  filling the screen below the phone's status bar. The Cassandra bar isn't shown there (the site's menu is at
  the top): it slides up and fades with the swipe from Sign-ups, and comes back with the swipe back. It loads the first time it's shown (on the front page), then stays wherever you
  browsed to while the app is open. Swipe right to go back to Sign-ups; pull down at the top to reload it;
  tapping the globe again scrolls it to the top. "Open the full site" (Settings, the login screen) and the Games
  tab's "Go to the full Cassandra site" come here too, so the player stays in the installed app; the tab is open
  to the logged out, as the site is (`showSite` in `lib/siteFrame.ts`). The frame is the same site, so the app listens to touches inside
  it and passes swipes and pulls on (`composables/useFrameRelay.ts`). A sideways swipe on a wide table scrolls
  the table first, and goes back only once the table is at its left end. The site knows when it's framed
  (`web/src/lib/appFrame.ts`): no "new mobile experience" banner, other sites open in a new tab, and links
  into `/m/` open in the app itself. The server lets only our own pages frame it (`frame-ancestors 'self'`).
- **Home screen (PWA):** "Add to Home Screen" gives an app with Cassy's face as its icon that opens full screen.
  On an iPhone the home-screen app has its own login, separate from Safari's.
  - **vite-plugin-pwa** (`vite.config.ts`) writes the manifest and a service worker. The worker keeps the app
    itself (code, styles, fonts, Cassy's pictures), so it opens instantly and still opens offline. It never keeps
    API data: games and chat always come live. The page itself comes from the network first (the server gives it
    a fresh nonce each time); the worker keeps the last copy for when the phone is offline.
  - **Offline:** a snackbar says so. When the connection comes back, games, sign-ups and the chat room list reload.
  - **A list that fails to load** (the server refused or broke): Games, Chat and Sign-ups say so, with Try again
    (`src/components/LoadError.vue`). Once a list has loaded, a failed refresh keeps showing what was there.
  - **After a deploy:** the app updates itself. The new worker takes over at once, and the app reloads when
    nothing is being typed and no sheet, dialog or drawer is open; otherwise it waits until you next come back
    to the app (`src/lib/appUpdate.ts`). It never reloads on the first install. Chat drafts are kept per room,
    so a reload loses nothing. Phones look for a new version when the app comes back to the front, and hourly.
    The server never caches `sw.js`.
  - **Copies installed before the rebuild** asked before updating, and their code doesn't know the rule above.
    The first new worker on such a phone sees the old copy's kept page (`/m/index.html`) while installing, then
    reloads its open windows once (`public/sw-takeover.js`, loaded by the worker through `importScripts`).
  - **Not in `npm run dev`:** there's no service worker there.
  - **Icons** (`public/icon-*.png`, `public/apple-touch-icon.png`) are head-and-shoulders crops of
    `art/rome/a-young-woman-from-ancient-rome-upscaled.png`: `cwebp -crop 175 85 380 380` (maskable:
    `-crop 128 38 475 475`, looser because Android trims it to its central 80%). The link-preview picture and the
    in-app avatar use the avatar crop, `-crop 83 95 560 560`.

Out of scope for now: physics orders (switched off in production) and moderator tools.

## Running it

You need Node.js 20.19+ or 22.12+ (`brew install node` gives you the latest). The app is one of the
repo's npm workspaces (`shared`, `server`, `web`, `mobile`), so install from the repo root:

```bash
npm install                        # in the repo root: every workspace, one lockfile
npm run dev --workspace mobile     # fake data: http://localhost:5181/m/ (and the Mac's network address)
npm run dev:api --workspace mobile # the development API (repo root: npm run dev:api, port 3100)
npm run dev:site --workspace mobile # the same over https, with the desktop site at / (one login for both)
```

**One login for the app and the site (`dev:site`).** Production serves the site at `/` and the app at `/m/`
from one address, so they share the login cookie (`__Host-`, https only). `dev:site` does the same in development:
https on 5181 with a self-signed pair in `mobile/.cert/` (git-ignored; make one with
`openssl req -x509 -newkey rsa:2048 -nodes -days 90 -subj "/CN=Cassandra mobile dev" -addext "subjectAltName=IP:<this Mac>,IP:127.0.0.1,DNS:localhost" -keyout mobile/.cert/key.pem -out mobile/.cert/cert.pem`),
`/api` to the API in `CASSY_API_URL` (the one the desktop server uses), and every other address outside `/m/` to
the desktop site's server on 5180. Open `https://<this Mac>:5181/` for the site and `https://<this Mac>:5181/m/` for
the app. A login or logout in one shows in the other at once: in other tabs and in the Full site tab's frame
(the BroadcastChannel `cassandra.login`), and on other devices through the live stream.

The development server listens on the network, so a phone on the same Wi-Fi can open
`http://<this Mac>:5181/m/`. Every address outside `/m/` goes on to the desktop site's development
server (`npm run dev --workspace web`, https on port 5180; another one with `CASSY_WEB_URL`), so the
Full site tab's frame comes from the same address as the app, as in production. Addresses are plain paths under `/m/` (`/m/chat/5`); old `/m/#/…`
bookmarks open the Games tab.

**Fake data (mock mode).** `src/mock/server.ts` stands in for the API inside the browser: it replaces
`fetch` for `/api/…` and the `EventSource` for the live stream, so the app runs its real code
(`cassy-shared/client`, the stores, the queries) against `src/mock/data.ts`. It follows the server's
rules (read windows, hidden members and messages, aliases without avatars, post limits, read
pointers, 5-minute edits, order rules). Every 25 seconds another player types, then posts. None of it
reaches a build.

- Log in as **Todd / wolf**. **Banned / wolf** shows the blocked message; three wrong passwords show
  the 2-minute wait. "Create an account" and "Forgot your password?" only say a password would be sent.
- Switches, added to the address (kept for the visit):

| Switch | What it shows |
| --- | --- |
| `?mock=offline` / `?mock=online` | The live stream never connects ("Reconnecting"), and back |
| `?mock=safari` | The Notifications screen as a Safari tab on an iPhone shows it |
| `?mock=denied` | The Notifications screen after the phone said no |
| `?mock=phone` | Back to a phone that can get notifications |
| `?mock=breached` / `?mock=safe` | Your password was found in a breach: the dot on ☰ and the Settings notice, and back |
| `?mock=broken` / `?mock=fixed` | The game, sign-up and chat room lists answer a server error: each tab's "Try again", and back |

Other commands (with `--workspace mobile`, or from `mobile/`):

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Checks types without building |
| `npm test` | The app's tests (Vitest in happy-dom). The root `npm test` runs them after the lint and the other workspaces' tests. |
| `npm run build` | Checks types, then builds to `mobile/dist/` (git-ignored). Fails on any type error. |
| `npm run preview` | Serves the build locally to check it |

Package versions are pinned exactly: the root `.npmrc` sets `save-exact=true`.

**TypeScript stays on 6.x for now.** `vue-tsc` (which type-checks `.vue` files) needs TypeScript's
JavaScript compiler, which TypeScript 7 no longer ships. Move to 7 once a `vue-tsc` release supports it.

## How it's built and served

- **Serving:** the new server (`server/src/web/site.ts`) serves `mobile/dist` at `/m/` and answers any
  other address under `/m/` with the app's page.
- **Caching:** `index.html` and `sw.js` are checked on every visit, so a deploy shows up straight away;
  `assets/*` have content hashes in their names and are cached for a year.
- **Content-Security-Policy:** scripts, API calls, fonts and images only from the site. The server puts a
  fresh nonce in `<meta name="csp-nonce">`, and Vuetify gives its theme styles that nonce (`plugins/vuetify.ts`).

## How it's organized

```
src/
  main.ts             Starts the app; in mock mode, puts the fake server in place first.
  mock/server.ts      The fake API and live stream for mock mode. Never in a build.
  mock/data.ts        Fake data in the API's shapes: games, tallies, sign-ups, chat rooms and messages, orders.
  mock/avatars.ts     Stand-in avatars for the mock players.
  stores/             Pinia stores on Pinia Colada queries: session, games, signups, push. The live stream and chat are
                      cassy-shared's useLiveStore and useChatStore, which the desktop site uses too (stores/chat.ts re-exports it).
  views/              One file per screen: HomeView (games), SignupsView, ChatListView, ChatRoomView (rooms and
                      threads), NotificationsView, LoginView.
  components/         GameCard, GameActionSheet, AppBar, AppNav (floating tab bar), AppSheet (swipe-to-close bottom
                      sheet), SettingsDrawer, CassyAvatar, ...
  lib/voteLead.ts     Vote-lead and tiebreak rules (the server's tally rules).
  lib/orderHistory.ts Order history for display: cancels folded into their orders, grouped by action.
  lib/signups.ts      Sign-up filters and sorting.
  lib/time.ts         Every clock time and day boundary, in the zone and 12/24-hour format from Settings.
  lib/settings.ts     The Settings choices, kept in localStorage.
  lib/chatFormat.ts   The composer's formatting pill and markers; the markup itself is cassy-shared/chat.
  lib/webPush.ts      This phone's side of Web Push (the service worker's pushManager).
  lib/pushOpen.ts     A tapped notification's place, from the push worker's message.
  composables/        Shared clock (useNow); reload on reconnect or return (useAutoRefresh); swiping between tabs
                      (usePageSwipe) and closing sheets (useSheetSwipe).
  styles/main.css     Theme backgrounds, typography helpers.
  plugins/vuetify.ts  Colors for light and dark themes.
test/                 Vitest: helpers, stores, the update rule, the list screens' states and the order sheet (mountApp.ts mounts them on the mock server).
public/               Copied into the build as is: home-screen icons, manifest, link-preview picture, favicon.
art/                  Cassandra's artwork: the originals that icons, avatars and other pictures are cut
                      from (see art/README.md). Not built or served.
  rome/               The young Roman woman, Cassandra's long-time avatar (the current icons and avatar).
  priestess/          The High Priestess home-screen icon and link-preview picture, kept for switching back.
```

Rules that keep it easy to work on:

- **Screens never call the API.** They read from stores, which use the shared client and queries.
- **The API's shapes are `cassy-shared/api`** (zod). If a field isn't in a shape, the app can't use it.
- **The vote-lead rule is a pure function** (`lib/voteLead.ts`).

## Design rules

- **Use Vuetify components wherever possible.** Before hand-building any UI, look for a component or prop that already does it: first in Vuetify's documented API (the Vuetify MCP server, `https://mcp.vuetifyjs.com/mcp`, or the docs), then in `node_modules/vuetify/lib/components/` for behavior the docs leave out (for example `v-slide-group` has `draggable` and `scroll-snap`; the vote bars are `v-progress-linear` with its buffer bar). Hand-built markup only when Vuetify has nothing for it.
- **"Moonlit village" look:** dark-first, with a parchment light theme that follows the phone's setting. Headings use Fraunces and text uses Inter. Both fonts are bundled, so no requests go to Google.
- **Call her "Cassandra"** in anything players see or hear (labels, alt text, messages), never "Cassy".
  File names and code may keep "cassy".
- **Red only ever means "you lead the vote".** Amber means "act soon". Don't use red for anything else, including notification badges.
- **Feed-app behavior:**
  - The tab bar is always visible (hiding it on scroll got in the way).
  - Tapping the current tab scrolls back to the top.
  - Pull down to refresh.
  - Games, sign-ups and the chat room list also reload when the connection comes back, and when you return to the
    app after more than a minute away (`composables/useAutoRefresh.ts`).
  - **Live** (`useLiveStore`, cassy-shared/queries): one stream (`GET /api/live`, server-sent events) brings new messages, read
    pointers, votes, orders, room changes and typing as they happen. Chat lines go into the chat store: they
    appear in an open room (following you down if you're at the bottom), and update unread counts, previews and
    the badge. Other events refresh the queries they touch. A room opened before reopens straight from the store.
  - Each tab remembers its scroll position.
- **Cassy's avatar:** the app uses the site's long-time avatar, the young Roman woman
  (`src/assets/cassy-rome*.webp`, made from the originals in `art/rome/`).
  The High Priestess portrait (`src/assets/cassy-priestess*.webp`, the project owner's own generated
  artwork) is kept for later. To switch, change the two imports in `CassyAvatar.vue`.

## Same permissions as the main site

Everything the app does goes through the API's own permission checks, the same ones the desktop site
uses, so the app never shows anyone something the site would hide from them. The secrecy pledge
(`werewolf/secrecy_pledge.html`) is the source of truth.

- **The app has no checks of its own.** A new endpoint for the app repeats the site's checks exactly, in
  the server, with a test.
- **The API returns only what the site shows that user:** aliases (never the real name) in alias rooms,
  no avatar under an alias or for a hidden member, hidden members and messages hidden, messages only
  inside your read window, group orders only to the group's members, and no roles.
- **The server decides what you may do** (for example `cannotPostReason`). The app only shows it.
- **Writes are never `GET`:** `POST`, `PUT` or `DELETE` with the `X-Cassy-Request: 1` header (the shared client adds it).
