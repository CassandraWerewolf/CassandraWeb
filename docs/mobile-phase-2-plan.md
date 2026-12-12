# Cassy mobile, phase 2: real data

Status: **draft for Todd's approval.** Nothing here is built yet.

Decided 2026-12-12: the app has its own **login/logout screen** using the site's existing login
code, and the planned auth work (PR A) is finished before step 9.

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
3. **No push, no background polling** (Vultr cost). The app loads on open, on pull-to-refresh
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
  existing session cookie. No new accounts and no tokens stored on the phone.
- **Not logged in:** the API answers `401` with JSON (never the HTML login page), and the app
  shows its own login screen: user name, password, "Keep me logged in", and a "Request a
  password" link to the full site's `signup.php`.
- **Login uses the site's own code.** The check in `php/accesscontrol.php` (user lookup, password
  check, blocked users, cookies) moves into shared functions. Every page keeps showing exactly
  what it shows today, and `api/login.php` calls the same functions and answers JSON instead of
  HTML. Same rules, same cookies, one copy.
- **Logout uses `/logout.php` as it is.** It clears the same cookies and session.
- **Writes** (send a message, mark read, submit/cancel/lock orders) are `POST` only and need a
  CSRF token. `/api/me.php` hands out the token, and the app sends it in an `X-CSRF-Token`
  header. The same helper becomes the basis of the site-wide CSRF work (PR B).
- **Hash URLs** (`/m/#/chat/501`): Apache serves one `index.html`, so no rewrite rules are needed.

## Where each piece of data comes from

| App call (`src/api/index.ts`) | Server source |
| --- | --- |
| `getMe` | Logged-in user (`$uid`), `Users.name`, plus the CSRF token |
| `getActiveGames` | `Players` + `Games` where the effective status is In Progress (sub-threads use the parent's status, as `perm_game` does) and you are alive |
| · `next_dusk` | `Games.automod_nextdeadline` when set; otherwise computed from `deadline_speed`: Standard = next `lynch_time` on an `Auto_dusk` weekday, Fast = `automod_phase_change` + day length. **Timezone to confirm** (see open questions). |
| · `tally` | `Tally_votes` for the current day (the app's `voteLead.ts` applies the same LHLV/LHV rules as the views) |
| · `action_status` | `Players.ga_desc` / `ga_lock` + today's `Game_orders` |
| `getSignups` | `Games` in Sign-up, with `Players` count and whether you're in |
| `getChatRooms` | `Chat_rooms` + your `Chat_users` row. Unread count and last message inside your open/close window. Members: alias or name, never `<!-- invis -->` or members who left. `can_post` + reason from `chat_user_can_post`. |
| `getChatMessages` | `Chat_messages` in your window, `coalesce(alias, name)`, `from: me/player/cassy`, no `user_id` |
| `markChatRead`, `sendChatMessage` | Same writes as `get_game_chat.php` (post rules from #56; post limits counted, not enforced) |
| game actions | The rules in `game_action.php` and the order form in `game_chat_functions.php`, moved into shared functions first |

## Steps (each one is a PR: VM-tested, then merged by Todd)

0. **Auth PR A first** (already planned in the security work): remember-me tokens instead of the
   plain password in the `cassy_pwd` cookie, `password_hash` with all MD5 hashes wrapped. Written
   so the login check is a set of functions (log in, current user, blocked) that both the pages
   and the API call. Why first: "Keep me logged in" on phones would otherwise store each player's
   plain password in a cookie for a year, and PR A rewrites this same code anyway.
1. **API foundation and login.** Add `werewolf/api/_bootstrap.php` (JSON output, `no-store`
   caching, `401` instead of the login page, `POST` + CSRF check for writes, `403` on refused
   checks), `api/me.php` and `api/login.php`. Test: wrong password, unknown user and blocked
   (level 0) user are refused with the same message the site gives; a normal user gets their
   name; `/logout.php` ends the session for both the app and the site.
   **Mockup first:** before this PR, the login and logout screens are added to the phase 1
   mockup on fake data for Todd's review.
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
8. **Build it into the image.** Add a Node build stage to `php/Dockerfile` that runs
   `npm ci && npm run build` (the build includes the type check) and copies `mobile/dist` to
   `/var/www/html/m/`. Apache cache headers: `index.html` never cached, hashed assets cached for a
   year. Add npm to Dependabot. **Ships unlinked:** `/m/` works, but nothing on the main site
   points to it yet.
9. **Try it, then link it.** Todd and a few players use it for a while. When it's ready, add a
   "Mobile" link to the main site's menu. **Before this step:** the planned auth and CSRF work
   (PR A in step 0, and PR B: CSRF tokens across the main site) is finished.

## Permission matrix (every endpoint, every step)

Run in the dev VM as each of these users, scripted with curl, and keep the script for later PRs:

| Who | Expect |
| --- | --- |
| Logged out | `401`, no data |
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
2. ~~Auth PR A~~ **Decided:** finish the planned auth work before step 9. Doing PR A as step 0 is
   **Recommended** (see step 0 for why).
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
