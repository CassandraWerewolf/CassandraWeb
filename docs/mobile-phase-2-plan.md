# Cassy mobile, phase 2: real data

Status: **draft for Todd's approval.** Steps 1–9 are not built yet.

Decided 2026-12-12: the app has its own **login/logout screen** using the site's existing login
code, and the planned auth work (PR A) is finished before step 9.

Updated 2026-12-12 after the security work went live: login tokens and password hashing (#72),
the encrypted BGG password (#73), CSRF protection for POSTs plus security headers (#74) and for
links that change data (#75). The site no longer uses PHP sessions. Step 0 and the step 9
prerequisites are done, and the API sections below now use that code.

Phase 1 (branch `mobile`) is a working mockup on fake data. Phase 2 connects it to the live
site: a small PHP JSON API, the app built into the site's Docker image and served at
`https://cassandrawerewolf.com/m/`.

## Ground rules

1. **Same permissions as the main site.** Every endpoint calls the same checks the main site
   uses (`php/permissions.php`, `chat_user_can_post`, the `Agent::permitted()` rules). Rules that
   exist only inline in a page are first moved into a shared function, with the page switched
   over and no change in behaviour, and then the API calls that function. Never a second copy.
2. **Send only what `mobile/src/api/types.ts` describes.** If a field isn't in a type, the server
   doesn't send it. Chat data has no user ids, no real names behind aliases, no hidden members,
   and no posts outside your read window.
3. **No push, no background polling** (Vultr cost). *Updated 2026-12-14:* chat checks for new
   messages on a timer while the app is on screen (1 s in a room, as the chat page does; 5 s on the
   room list; 30 s elsewhere), one request for all rooms (`api/chat_updates.php`). Everything else
   still follows this rule. The app loads on open, on pull-to-refresh
   and after you post. Countdowns tick on the phone.
4. **One small PR per step.** Merging deploys, so every PR is tested in the dev VM
   (`pr-test <n>`) before it is merged.
5. **No paid services** (no AI, no push provider).

## How it fits together

```
phone ── https://cassandrawerewolf.com/m/            static app (Vue build, in the web image)
      └─ https://cassandrawerewolf.com/api/*.php      JSON endpoints, same login cookie
                     │
                     └─ php/permissions.php, shared chat/game rules, existing views
                        (Tally_display_lhlv/_lhv, Tally_votes), MariaDB
```

- **Same site, same login.** `/m/` and `/api/` are on the main domain, so the browser sends the
  site's one login cookie, `__Host-cassy_auth` (HttpOnly, Secure, SameSite=Lax). There is no PHP
  session: every request is checked against the login token in the database. No new accounts,
  and nothing the app's JavaScript can read or store.
- **Not logged in:** the API answers `401` with JSON (never the HTML login page), and the app
  shows its own login screen: user name, password, "Keep me logged in", and a "Request a
  password" link to the full site's `signup.php`.
- **Login uses the site's own code** (`php/auth.php`, done in #72):
  - `auth_attempt_login($name, $password, $remember)` answers `ok`, `bad_credentials` or `blocked`;
  - `auth_user()` gives the logged-in user;
  - `auth_logout()` ends this browser's login.

  `api/login.php` calls them and answers JSON instead of HTML. Same rules, same cookie, one copy.
  "Keep me logged in" is the site's "Permanent Login": a one-year token. Without it, the cookie
  ends with the browser session.
- **Logout:** `api/logout.php` (`POST`) calls `auth_logout()`, as `/logout.php` does. Like the
  site's logout, it also forgets the saved BGG password. Logging out on either the app or the site
  logs out both.
- **Writes use the site's CSRF check** (`php/csrf.php`, done in #74/#75):
  - Every request that changes data is a non-`GET` request (`POST`, `PUT` or `DELETE`) and sends
    `X-Cassy-Request: 1`, as the site's own chat script does.
  - `api/_bootstrap.php` refuses (`403`) any non-`GET` request without that header, or one the
    browser labels as cross-site (`Sec-Fetch-Site` / `Origin`). Another site can't add a custom
    header, or send `PUT`/`DELETE` or JSON, without CORS permission, which Cassy never gives.
  - So the app needs no CSRF token, and `GET` handlers never change data.
- **Request bodies are JSON.** The bootstrap decodes `php://input` for every method, because PHP
  fills `$_POST` only for form-encoded `POST`s.
- **Hash URLs** (`/m/#/chat/501`): Apache serves one `index.html`, so no rewrite rules are needed.

## Where each piece of data comes from

| App call (`src/api/index.ts`) | Server source |
| --- | --- |
| `getMe` | Logged-in user from `auth_user()`: id and `Users.name` |
| `getActiveGames` | `Players` + `Games` where the effective status is In Progress (sub-threads use the parent's status, as `perm_game` does) and you are alive |
| · `next_dusk` | `Games.automod_nextdeadline` when set; otherwise computed from `deadline_speed`: Standard = next `lynch_time` on an `Auto_dusk` weekday, Fast = `automod_phase_change` + day length. **Timezone to confirm** (see open questions). |
| · `tally` | `Tally_votes` for the current day (the app's `voteLead.ts` applies the same LHLV/LHV rules as the views) |
| · `action_status` | `Players.ga_desc` / `ga_lock` + today's `Game_orders` |
| `getSignups` | `Games` in Sign-up, with `Players` count and whether you're in |
| `getChatRooms` | `Chat_rooms` + your `Chat_users` row. Unread count and last message inside your open/close window. Members: alias or name, never `<!-- invis -->` or members who left. `can_post` + reason from `chat_user_can_post`. |
| `getChatMessages` | `Chat_messages` in your window, `coalesce(alias, name)`, `from: me/player/cassy`, no `user_id` |
| `markChatRead` (`PUT`), `sendChatMessage` (`POST`) | Same writes as `get_game_chat.php` (post rules from #56; post limits count down, and at 0 database triggers lock the room or the member's place) |
| game actions | The rules in `game_action.php` and the order form in `game_chat_functions.php`, moved into shared functions first |

## Steps (each one is a PR: VM-tested, then merged by Todd)

Steps 1–6 are server-only PRs branched from `main`. The app (`mobile/`) stays on the `mobile`
branch until step 7 connects it, and it reaches `main` in step 8.

0. ~~**Auth PR A first.**~~ **Done** (#72, #73): login tokens instead of the plain password in a
   cookie, `password_hash` with all MD5 hashes wrapped, and the login check as shared functions in
   `php/auth.php` that the pages and the API both call.
1. **API foundation and login.** Add `werewolf/api/_bootstrap.php`. It:
   - answers JSON with `Cache-Control: no-store`;
   - answers `401` JSON instead of the login page, and treats a blocked (level 0) user as logged out;
   - decodes JSON bodies;
   - refuses, with `403`, writes without `X-Cassy-Request` or labelled cross-site, and refused
     permission checks;
   - allows only the methods each endpoint lists.

   Then add `api/me.php` (`GET`), `api/login.php` (`POST`) and `api/logout.php` (`POST`).
   **Test:**
   - wrong password, unknown user and blocked user get the same refusal the site gives;
   - a normal user gets their name;
   - "Keep me logged in" gives a one-year cookie, and without it a browser-session cookie;
   - logging out in the app logs out the site, and the other way round;
   - a login or write without the header, or labelled cross-site, is refused.

   The login and logout screens are already in the mockup (`e6a6c0a`).
2. **Games and sign-ups (read only).** `api/games.php`, `api/signups.php`, and one PHP function
   for "next dusk". Test: for a set of dev games, the dusk time and tally match what the game
   page shows.
3. **Move the chat rules into shared functions** (`php/chat_rules.php`): read window, visible
   members, display names, `chat_user_can_post`. Switch `game_chat_functions.php` and
   `get_game_chat.php` over with no change in behaviour. Test: a page crawl is identical to `main`.
4. **Chat (read).** `api/chat_rooms.php`, `api/chat_messages.php`. Test: run the **permission
   matrix** (below), and check that unread counts match the chat page for the same user.
5. **Chat (write).** `api/chat_read.php`, `api/chat_send.php`. Test: locked room, user locked,
   closed window, Finished game and non-member are all refused. A post shows up on the main site.
6. **Game actions.** Move the order rules out of `game_action.php` into shared functions, then
   `api/game_actions.php` (get / submit / cancel / lock). Test: same results as the chat page's
   order form, including group orders and the daykill option.
7. **Connect the app.** Replace the bodies in `src/api/index.ts` with `fetch()` calls, keeping
   the function names and types. Keep the mock data for design work: `npm run dev` uses the
   mock, and `npm run dev:vm` proxies `/api` to the dev VM.
8. **Build it into the image.** A Node build stage in `php/Dockerfile` runs
   `npm ci && npm run build` (the build includes the type check) and copies `mobile/dist` to
   `/opt/cassy-mobile`, served at `/m/` by `php/mobile.conf`. It's outside `/var/www/html`
   because the dev setup mounts `werewolf/` there, which would hide it from `pr-test`. Apache
   cache headers: `index.html` never cached, hashed assets cached for a year; a
   Content-Security-Policy for `/m/` only. npm added to Dependabot; `.dockerignore` keeps
   `node_modules` and local secrets out of the build. **Ships unlinked:** `/m/` works, but
   nothing on the main site points to it yet.
9. **Try it, then link it.** Todd and a few players use it for a while. When it's ready, add a
   "Mobile" link to the main site's menu. The prerequisites for this step, the auth work (#72,
   #73) and the CSRF work across the main site (#74, #75), are done.

## Permission matrix (every endpoint, every step)

Run in the dev VM as each of these users, scripted with curl, and keep the script for later PRs:

| Who | Expect |
| --- | --- |
| Logged out | `401`, no data |
| Write without `X-Cassy-Request`, or labelled cross-site | `403`, nothing changed |
| Blocked user (level 0) | `401`, no data |
| Logged in, not in the game or room | `403`, no data |
| Player in the game | Only their own rooms, window, aliases |
| Replaced player | Same as the main site shows them |
| Dead player | Same as the main site shows them |
| Moderator | Same as the main site shows them |
| Finished game | Read only, as on the main site |

Plus a leak check on every chat response: no `user_id`, no `<!-- invis -->`, no real name behind
an alias, no posts outside the window.

## Open questions for Todd

1. ~~Login~~ **Decided:** a login/logout screen in the app, using the site's login code.
2. ~~Auth PR A~~ **Done** (#72–#75).
3. **Dusk time zone:** `lynch_time` is a time of day with no time zone. Is it BGG (US Eastern)
   time, and how are Fast games' day lengths stored? I'll read the automod scripts to confirm
   before step 2.
4. **Refresh on return:** when you switch back to the app, reload if it's been more than a
   minute? It costs one request per return. **Recommended**, but it's your call on cost.
5. **Group orders in alias rooms:** the action sheet shows "by Grimm for Wolves". If the main
   site shows group members' real names there, we match it; if not, we show aliases. To check in
   step 6.
6. **Moderators:** phase 2 covers players only. Mod tools stay on the full site for now. OK?

## Not in phase 2

Push notifications, background polling, moderator tools, physics orders, sign-up from the app
(the sign-up card opens the game page on the full site), the desktop redesign.
