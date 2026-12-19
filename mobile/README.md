# Cassandra Mobile

A mobile-first front end for Cassandra Werewolf, built with Vue 3, Vuetify 4, Pinia and Vue Router.
It answers one question: **what needs me right now?**

> **Status: built into the site at `/m/`, not yet linked.** The app talks to the main site's
> JSON API (`werewolf/api/`). For design work, `npm run dev` still runs it on fake data
> (`src/mock/data.ts`). Step 9 adds a link to it from the main site.

## What it does

- **Games tab:** your active games, ordered by the next deadline (dusk by day, dawn by night).
  - **Headline:** says what matters most right now ("On the block in 2 games", "Next dusk in 5h 11m").
  - **Countdown:** each game shows a live countdown to dusk.
  - **Red** means you lead the vote. This uses the game's tiebreaker (LHLV or LHV). If no tiebreaker is set, any tie for the lead counts.
  - **Amber** means dusk is under an hour away, or you're tied but the tiebreaker saves you.
  - **Tally:** up to 5 players with votes, in the tally page's order (ties in tiebreak order). Your row is added if you're outside the top 5, or shown as "You 0". Nightfall-locked votes still count: they fill the bar from the left, darker and outlined, and a key appears only when a card shows both kinds.
  - **Tapping a card** opens the BGG thread at your first unread post (`/thread/<id>/new`).
  - **Chip on each card:** your game-action status. Tap it to submit, cancel or lock orders.
- **Chat tab:** rooms grouped by game, with unread rooms first. The tab's badge counts rooms with unread messages.
  - **Inside a room:** messenger-style bubbles in each player's colour, with aliases in alias rooms.
    Each run of messages shows the poster's BGG avatar, or their coloured initial when they have none.
    Under an alias, or for a hidden member, it's always the initial: a picture would show who it is.
  - **Day and Night labels** (☀ Day 3, ☾ Night 3) mark where each phase of the game began, from
    `Game_day_log` (`/api/chat_phases.php`).
  - **Swipe left** to see every message's time, as on Instagram. **Swipe right** to go back to the rooms.
  - **Opening a room:** the first unread message is at the top of the screen, under a "New messages" line. New messages glow moon silver and fade once they've been on screen.
  - **Scrolling up** loads older messages, 100 at a time, back to "Start of chat".
  - **Formatting:** highlight text for the Bold / Italics / Underline / Strikethrough pill, or type `**bold**`, `*italic*`, `__underline__`, `~~strike~~`.
  - **Locked rooms and post limits** are shown in place of the typing box, or above it. A post limit counts down with each post, and at 0 the room (or your place in it) locks.
  - **⚡ button:** opens game actions. Orders can be posted, in bold, to the rooms you tick. Only "Mod chat -" rooms are ticked by default, as on the full site.
- **Sign-ups tab:** games open for sign-up, each with a seat meter.
  - **Filters** (on the page, and next to "Open for sign-up" on Home): complexity, **Hide stale games**
    (on by default; the same rule as the site's front page and the stale-games job), and sort by soonest
    start or fewest seats left. A dot on the button shows when filters differ from the defaults.
  - Dates, dusk and dawn follow the time setting (below), with the zone named.
- **Swipe sideways** between the tabs (Games → Chat → Sign-ups): the next tab slides in with your finger.
  There's no wrapping; the ends give a small stretch.
- **Settings** (☰ at the right of every page header): Theme (Light · Same as phone · Dark), Show times in
  (BGG time, i.e. Central · My time), Clock (12-hour · 24-hour), Open the full site, and Log out. Kept per
  device in localStorage (`lib/settings.ts`). A sign-up's start date always stays the BGG day.
- **Bottom sheets** (filters, game actions) close with a swipe down (`AppSheet`, `useSheetSwipe`).
- **Full site:** the globe icon links to the full site.
- **Home screen (PWA):** "Add to Home Screen" gives an app with Cassy's face as its icon that opens full screen.
  On an iPhone the home-screen app has its own login, separate from Safari's.
  - **vite-plugin-pwa** (`vite.config.ts`) writes the manifest and a service worker. The worker keeps the app
    itself (code, styles, fonts, Cassy's pictures), so it opens instantly and still opens offline. It never keeps
    API data: games and chat always come live.
  - **Offline:** a snackbar says so. When the connection comes back, games, sign-ups and the chat room list reload.
  - **After a deploy:** a "new version" snackbar offers Reload. It never reloads by itself, so a half-typed chat
    message isn't lost. Phones look for a new version when the app comes back to the front, and hourly.
    Apache never caches `sw.js` (`php/mobile.conf`).
  - **Not in `npm run dev`:** there's no service worker there.
  - **Icons** (`public/icon-*.png`, `public/apple-touch-icon.png`) are head-and-shoulders crops of
    `art/rome/a-young-woman-from-ancient-rome-upscaled.png`: `cwebp -crop 175 85 380 380` (maskable:
    `-crop 128 38 475 475`, looser because Android trims it to its central 80%). The link-preview picture and the
    in-app avatar use the avatar crop, `-crop 83 95 560 560`.

Out of scope for now: physics orders (switched off in production) and moderator tools.

## Running it

You need Node.js 20.19+ or 22.12+ (`brew install node` gives you the latest).

```bash
cd mobile
npm install      # first time, and after package.json changes
npm run dev      # fake data: http://localhost:5173/m/
npm run dev:vm   # real data from the dev VM (its /api), at the same address
```

`npm run dev:vm` sends `/api` and `/avatars` to the dev VM (`https://172.16.69.50:8443`; set `CASSY_VM` to use another
address). Log in with a real account from the VM's data. The login cookie needs a secure page:
browsers count `http://localhost` as one, but not your Mac's network address, so on a phone test the
build the VM serves at `https://172.16.69.50:8443/m/` (after `pr-test`, or any image build there).

## How it's built and served

- **Build:** `php/Dockerfile` has a Node stage that runs `npm ci` and `npm run build` (type check
  first), so a type error stops the image build and the deploy. Only `dist/` is copied into the site
  image, at `/opt/cassy-mobile`; Node is not in the site's image.
- **Serving:** `php/mobile.conf` maps `/m/` to that folder. It's outside the web root on purpose: the
  dev setup mounts `werewolf/` over `/var/www/html`, which would hide it. The router uses hash URLs
  (`/m/#/chat`), so Apache needs no rewrite rules.
- **Caching:** `index.html` is checked on every visit (`no-cache`), so a deploy shows up straight away;
  `assets/*` have content hashes in their names and are cached for a year.
- **Content-Security-Policy** (for `/m/` only): scripts, API calls, fonts and images only from the
  site, no inline scripts; inline styles are allowed for Vuetify.
- **Updates:** Dependabot opens npm PRs for `mobile/` weekly.

On fake data, log in with the mockup accounts: **Todd / wolf** logs in, **Banned / wolf** shows the blocked
message, and anything else shows the wrong-password message. "Keep me logged in" keeps you logged
in after closing the browser; log out from Settings (☰ at the top right). The mock players' avatars are
emoji stand-ins (`src/mock/avatars.ts`).

To try it on your phone, on the same Wi-Fi:

```bash
npm run dev -- --host   # open the "Network" address it prints, ending in /m/
```

Other commands:

| Command | What it does |
| --- | --- |
| `npm run typecheck` | Checks types without building |
| `npm run build` | Checks types, then builds to `mobile/dist/` (git-ignored). Fails on any type error. |
| `npm run preview` | Serves the build locally to check it |

Package versions are pinned exactly. `.npmrc` sets `save-exact=true`, so new installs are pinned too.

**TypeScript stays on 6.x for now.** `vue-tsc` (which type-checks `.vue` files) needs TypeScript's
JavaScript compiler, which TypeScript 7 no longer ships. Move to 7 once a `vue-tsc` release supports it.
Vite strips types itself, so the TypeScript version doesn't affect the built app.

## How it's organised

```
src/
  api/types.ts        What the server sends: the API contract. Start here.
  api/index.ts        The only data source the stores use.
  api/http.ts         The real API (fetch() to /api/...). What every build uses.
  api/mock.ts         The same functions on fake data, for `npm run dev`. Never in a build.
  mock/data.ts        Fake database rows: games, sign-ups, chat rooms, messages and game actions.
  mock/avatars.ts     Stand-in avatars for the mock players.
  stores/             Pinia stores: session, games, signups, chat, actions.
  views/              One file per screen: HomeView (games), SignupsView, ChatListView, ChatRoomView.
  components/         GameCard, GameActionSheet, AppNav (floating tab bar), AppSheet (swipe-to-close bottom
                      sheet), SettingsDrawer, CassyAvatar, ...
  lib/voteLead.ts     Vote-lead and tiebreak rules (mirrors the Tally_display_lhlv / _lhv views).
  lib/orderHistory.ts Order history for display: cancels folded into their orders, grouped by action.
  lib/signups.ts      Sign-up filters and the stale rule (mirrors werewolf/php/stale.php).
  lib/time.ts         Every clock time and day boundary, in the zone and 12/24-hour format from Settings.
  lib/settings.ts     The Settings choices, kept in localStorage.
  lib/chatFormat.ts   Discord-style markers (**bold** etc.), mirroring the server's chat_markup().
  composables/        Shared clock (useNow); reload on reconnect or return (useAutoRefresh); live chat
                      (useChatPolling); swiping between tabs (usePageSwipe) and closing sheets (useSheetSwipe).
  styles/main.css     Theme backgrounds, typography helpers.
  plugins/vuetify.ts  Colours for light and dark themes.
public/               Copied into the build as is: home-screen icons, manifest, link-preview picture, favicon.
art/                  Cassandra's artwork: the originals that icons, avatars and other pictures are cut
                      from (see art/README.md). Not built or served.
  rome/               The young Roman woman, Cassandra's long-time avatar (the current icons and avatar).
  priestess/          The High Priestess home-screen icon and link-preview picture, kept for switching back.
```

Rules that keep it easy to connect to real data:

- **Screens never call the API.** They read from stores. Stores call `src/api/`.
- **`src/api/types.ts` defines the shape of the API.** `api/http.ts` and `api/mock.ts` offer the same functions
  (`api/check.ts` makes the type check fail if they drift apart). If a field isn't in a type, the app can't use it,
  so the server must not send it.
- **The vote-lead rule is a pure function** (`lib/voteLead.ts`), so the same rule can be reused with real data.

## Design rules

- **Use Vuetify components wherever possible.** Before hand-building any UI, look for a component or prop that already does it: first in Vuetify's documented API (the Vuetify MCP server, `https://mcp.vuetifyjs.com/mcp`, or the docs), then in `node_modules/vuetify/lib/components/` for behaviour the docs leave out (for example `v-slide-group` has `draggable` and `scroll-snap`; the vote bars are `v-progress-linear` with its buffer bar). Hand-built markup only when Vuetify has nothing for it.
- **"Moonlit village" look:** dark-first, with a parchment light theme that follows the phone's setting. Headings use Fraunces and text uses Inter. Both fonts are bundled, so no requests go to Google.
- **Call her "Cassandra"** in anything players see or hear (labels, alt text, messages), never "Cassy".
  File names and code may keep "cassy".
- **Red only ever means "you lead the vote".** Amber means "act soon". Don't use red for anything else, including notification badges.
- **Feed-app behaviour:**
  - The tab bar is always visible (hiding it on scroll got in the way).
  - Tapping the current tab scrolls back to the top.
  - Pull down to refresh.
  - Games, sign-ups and the chat room list also reload when the connection comes back, and when you return to the
    app after more than a minute away (`composables/useAutoRefresh.ts`).
  - **Live chat** (`composables/useChatPolling.ts`): one request (`/api/chat_updates.php`) brings new messages from
    all your rooms: every second while a chat room is on screen (as the full site's chat does), every 5 seconds on
    the room list, every 30 seconds elsewhere, and never while the app is hidden or offline. New messages go into
    the Pinia chat store: they appear in an open room (following you down if you're at the bottom), and update
    unread counts, previews and the badge. A room opened before reopens straight from the store.
  - Each tab remembers its scroll position.
- **Cassy's avatar:** the app uses the site's long-time avatar, the young Roman woman
  (`src/assets/cassy-rome*.webp`, made from the originals in `art/rome/`).
  The High Priestess portrait (`src/assets/cassy-priestess*.webp`, the project owner's own generated
  artwork) is kept for later. To switch, change the two imports in `CassyAvatar.vue`.

## Phase 2 rule: same permissions as the main site

Everything the app does must go through the same permission checks as the main site, so the
app never shows anyone something the main site would hide from them. The secrecy pledge
(`werewolf/secrecy_pledge.html`) is the source of truth.

- **Prefer the existing PHP code paths.** Any new endpoint (for example `werewolf/api/*.php`) includes
  `php/accesscontrol.php` and `php/permissions.php` and calls the **same helpers** the main site uses:
  `can_read_chat_room`, `can_use_game_chat`, `is_current_player`, `game_effective_status`,
  `chat_user_can_post`, and the rules in `Agent::permitted()`.
- **Never write a second copy of a check.** If a rule only exists inline in a page (for example posting
  rules in `get_game_chat.php`, order checks in `game_action.php`, who may see group orders in
  `game_chat_functions.php`, the `Chat_users` open/close read window, alias display), move it into a shared
  function first. Switch the page over with no change in behaviour, then call it from the new endpoint.
- **Return only what the main site shows that user:**
  - alias only (never the real name) in alias rooms
  - no user ids in chat data: each message carries `from` (`me` / `player` / `cassy`) and
    `author: {name, color, avatar}`, so an alias can't be matched to a player. `avatar` is `null` under an
    alias or for a hidden member (the avatar's file name holds the user id, so it's only sent beside the
    poster's own name; `bin/test_api_chat.php` checks this)
  - members the main site hides stay hidden (alias `<!-- invis -->`, or locked with a close time)
  - messages only inside that member's open/close window, and unread counts only from that window
  - group orders only to members of the group
  - no roles
- **The server decides what you may do**, for example `can_post` with a reason. The app only displays it.
- **Writes are never `GET`:** `POST`, `PUT` or `DELETE` with the `X-Cassy-Request: 1` header, checked by the site's own CSRF code (`php/csrf.php`).
- **Test with a permission matrix in the dev VM** before merging. Check each endpoint as: logged out, a blocked
  (level 0) user, a non-member, a replaced player, a dead player, a moderator, and a Finished game.

## Phase 2 notes

- **No push and no websockets,** to keep load on the server low. Games and sign-ups load when a screen opens, on pull-to-refresh, on reconnect and on return; countdowns tick on the phone. Chat is the one thing checked on a timer (see "Live chat" above), and only while the app is on screen.
- **Next dusk:** use `Games.automod_nextdeadline` when it's set. Otherwise, use `lynch_time` (BGG time) on the next day enabled in `Auto_dusk`.
- **Unread:** count `Chat_messages.post_time > Chat_users.last_view`, the same rule as `chat_function.php`.
- **Game-action posts** are stored as bold text (`<b>Kill Maple </b>`, `<b>Canceled Kill Maple</b>`) and arrive as ordinary messages. `ChatText.vue` shows any stored message safely: it rebuilds only bold, italics, underline, strike, line breaks and http(s) links, and never inserts raw HTML.
- **Login:** the site's own login code (`php/auth.php`) and its one login cookie; see `docs/mobile-phase-2-plan.md`.
