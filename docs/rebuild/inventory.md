# Rebuild inventory

Everything the PHP site has, and where it goes in the rebuild: every file in `werewolf/`, `bin/` and `php/`, every view, function and trigger, every remote call and every old URL. `bin/rebuild-inventory-check.mjs` fails CI if anything is missing here, or if a row names something that no longer exists. Plan: phase 1 of the main site rebuild.

**Columns**
- **Id:** a file path (`*` matches within a folder, `**` across folders), or `view:`, `function:`, `trigger:`, `rpc:` (remote call) or `url:` (old address).
- **Measured:** filled by the script's `--skeleton` mode: lines, a rough count of SQL statements, and flags (`login`, `BGG`, `GeekMail`, `files`, `acting GET link?`). A flag is a hint to check, not a finding.
- **What it does:** in a sentence or two, including its inputs.
- **Permissions:** who can use it, matching `php/permissions.php`.
- **Side effects:** GeekMail, BGG posts, files written, other tables changed.
- **New home:** the API endpoint, stored procedure(s), page route, job, or "dropped" (with the reason).
- **Status:** `todo` → `described` (the row is filled in) → `built` → `tested`.

Every SQL statement becomes a stored procedure. Every link that acts or carries a token becomes a POST call. Every login check moves to the central login.

## Scripts and jobs (bin/)

| Id | Measured | What it does | Permissions | Side effects | New home | Status |
|---|---|---|---|---|---|---|
| `bin/.gitignore` | 2 lines, ~0 SQL |  |  |  |  | todo |
| `bin/api_test_lib.php` | 112 lines, ~2 SQL; login |  |  |  |  | todo |
| `bin/automod.pl` | 446 lines, ~15 SQL; BGG, GeekMail |  |  |  |  | todo |
| `bin/automod_sub.pl` | 816 lines, ~45 SQL |  |  |  |  | todo |
| `bin/avatars.php` | 99 lines, ~3 SQL; files |  |  |  |  | todo |
| `bin/bad_names.txt` | 23 lines, ~0 SQL |  |  |  |  | todo |
| `bin/bgg/authenticate.pl` | 42 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `bin/bgg/check_bgg_user.pl` | 24 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `bin/bgg/create_thread.pl` | 41 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `bin/bgg/edit_article.pl` | 41 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `bin/bgg/reply_thread.pl` | 40 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `bin/bgg/retrieve_articles.pl` | 32 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `bin/bgg/retrieve_thread.pl` | 32 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `bin/bgg/send_geekmail.pl` | 48 lines, ~0 SQL; BGG, GeekMail |  |  |  |  | todo |
| `bin/check_cassy_username_on_bgg.pl` | 30 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `bin/collect_posts_fast.sh` | 73 lines, ~7 SQL |  |  |  |  | todo |
| `bin/create_cookie.pl` | 32 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `bin/delete_bogus_usernames.sh` | 23 lines, ~2 SQL |  |  |  |  | todo |
| `bin/delete_users.sh` | 23 lines, ~2 SQL |  |  |  |  | todo |
| `bin/force_scan.sh` | 10 lines, ~1 SQL |  |  |  |  | todo |
| `bin/game_function_sub.pl` | 525 lines, ~26 SQL; BGG, GeekMail |  |  |  |  | todo |
| `bin/get_bgg_username.pl` | 32 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `bin/get_names.sh` | 25 lines, ~2 SQL |  |  |  |  | todo |
| `bin/get_tally.pl` | 76 lines, ~5 SQL |  |  |  |  | todo |
| `bin/get_tally_inverted.pl` | 46 lines, ~4 SQL |  |  |  |  | todo |
| `bin/get_thread.py` | 156 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `bin/init_votes.sh` | 22 lines, ~7 SQL |  |  |  |  | todo |
| `bin/insert_votes_db.pl` | 108 lines, ~13 SQL |  |  |  |  | todo |
| `bin/post_thread_cookie.pl` | 71 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `bin/post_thread_pipe.pl` | 24 lines, ~0 SQL |  |  |  |  | todo |
| `bin/rebuild-inventory-check.mjs` | rebuild tool | Checks this inventory: every file, DB object, remote call and old URL has a row, and no row names something gone. `--skeleton` prints rows for what's missing. | CI and developers | none | Stays for the rebuild; removed with this inventory after the merge | built |
| `bin/run_automod.sh` | 16 lines, ~0 SQL |  |  |  |  | todo |
| `bin/run_collect_posts.sh` | 25 lines, ~0 SQL |  |  |  |  | todo |
| `bin/scan_posts_for_votes.pl` | 372 lines, ~10 SQL |  |  |  |  | todo |
| `bin/short.txt` | 44 lines, ~0 SQL |  |  |  |  | todo |
| `bin/stale_games.php` | 291 lines, ~9 SQL; BGG, GeekMail, files |  |  |  |  | todo |
| `bin/test_api.sh` | 201 lines, ~4 SQL |  |  |  |  | todo |
| `bin/test_api_chat.php` | 377 lines, ~30 SQL; login |  |  |  |  | todo |
| `bin/test_api_chat_phases.php` | 121 lines, ~14 SQL |  |  |  |  | todo |
| `bin/test_api_chat_write.php` | 229 lines, ~29 SQL; login, BGG |  |  |  |  | todo |
| `bin/test_api_game_actions.php` | 417 lines, ~33 SQL; login |  |  |  |  | todo |
| `bin/test_avatar.php` | 69 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `bin/test_chat_markup.php` | 80 lines, ~0 SQL |  |  |  |  | todo |
| `bin/test_close_game.php` | 124 lines, ~17 SQL |  |  |  |  | todo |
| `bin/test_game_day_log.php` | 141 lines, ~13 SQL |  |  |  |  | todo |
| `bin/test_game_deadlines.php` | 69 lines, ~0 SQL |  |  |  |  | todo |
| `bin/test_login_limit.php` | 154 lines, ~15 SQL; login |  |  |  |  | todo |
| `bin/test_password_rules.php` | 105 lines, ~11 SQL; login |  |  |  |  | todo |
| `bin/test_safe_html.php` | 93 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `bin/wrap_md5_passwords.php` | 81 lines, ~2 SQL |  |  |  |  | todo |

## Web server config (php/)

| Id | Measured | What it does | Permissions | Side effects | New home | Status |
|---|---|---|---|---|---|---|
| `php/Dockerfile` | 155 lines, ~0 SQL |  |  |  |  | todo |
| `php/avatars.conf` | 21 lines, ~0 SQL |  |  |  |  | todo |
| `php/dev-sites/000-default.conf` | 33 lines, ~0 SQL |  |  |  |  | todo |
| `php/logging.conf` | 22 lines, ~0 SQL |  |  |  |  | todo |
| `php/mobile.conf` | 38 lines, ~0 SQL |  |  |  |  | todo |
| `php/performance.conf` | 23 lines, ~0 SQL |  |  |  |  | todo |
| `php/remoteip.conf` | 25 lines, ~0 SQL |  |  |  |  | todo |
| `php/sites/000-default.conf` | 44 lines, ~0 SQL |  |  |  |  | todo |

## Pages (werewolf/)

| Id | Measured | What it does | Permissions | Side effects | New home | Status |
|---|---|---|---|---|---|---|
| `werewolf/.gitignore` | 5 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/.htaccess` | 30 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/activate_aliases.php` | 34 lines, ~2 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/admin/add_wotw.php` | 51 lines, ~2 SQL; login |  |  |  |  | todo |
| `werewolf/admin/automod_post.php` | 65 lines, ~1 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/admin/automod_running.php` | 68 lines, ~2 SQL; login |  |  |  |  | todo |
| `werewolf/admin/clean_cache.php` | 31 lines, ~0 SQL; login |  |  |  |  | todo |
| `werewolf/admin/game_ids.php` | 33 lines, ~1 SQL; login |  |  |  |  | todo |
| `werewolf/admin/index.php` | 26 lines, ~0 SQL; login |  |  |  |  | todo |
| `werewolf/admin/privileged_users.php` | 36 lines, ~1 SQL; login |  |  |  |  | todo |
| `werewolf/admin/signup.php` | 68 lines, ~3 SQL; login, BGG, GeekMail |  |  |  |  | todo |
| `werewolf/admin/user_ids.php` | 35 lines, ~1 SQL; login |  |  |  |  | todo |
| `werewolf/alias.php` | 72 lines, ~2 SQL; login |  |  |  |  | todo |
| `werewolf/assign_roles.php` | 93 lines, ~6 SQL; login |  |  |  |  | todo |
| `werewolf/autocomplete.php` | 112 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/autocomplete_functions.php` | 40 lines, ~3 SQL |  |  |  |  | todo |
| `werewolf/automod/.htaccess` | 8 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/automod/change_mode.php` | 64 lines, ~5 SQL; login |  |  |  |  | todo |
| `werewolf/automod/copy_role.php` | 38 lines, ~2 SQL; login |  |  |  |  | todo |
| `werewolf/automod/copy_template.php` | 55 lines, ~4 SQL; login |  |  |  |  | todo |
| `werewolf/automod/delete.php` | 43 lines, ~2 SQL; login, files |  |  |  |  | todo |
| `werewolf/automod/edit_functions.php` | 965 lines, ~12 SQL; login, files |  |  |  |  | todo |
| `werewolf/automod/edit_script.js` | 76 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/automod/index.php` | 46 lines, ~1 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/automod/new.php` | 256 lines, ~6 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/automod/new_template.php` | 60 lines, ~1 SQL; login |  |  |  |  | todo |
| `werewolf/automod/notice.txt` | 7 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/automod/template.php` | 182 lines, ~2 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/cancel_game.php` | 84 lines, ~1 SQL; login |  |  |  |  | todo |
| `werewolf/cassy_vote_tally.txt` | 66 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/change_log.html` | 54 lines, ~0 SQL; BGG, GeekMail |  |  |  |  | todo |
| `werewolf/competition/cc_challenge.php` | 65 lines, ~5 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/competition/cc_claim.php` | 26 lines, ~2 SQL; login |  |  |  |  | todo |
| `werewolf/competition/cc_control.js` | 15 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/competition/cc_mod.php` | 35 lines, ~3 SQL; login |  |  |  |  | todo |
| `werewolf/competition/cc_show_game_stats.php` | 410 lines, ~15 SQL; login, BGG, GeekMail, acting GET link? |  |  |  |  | todo |
| `werewolf/competition/index.php` | 65 lines, ~1 SQL; login |  |  |  |  | todo |
| `werewolf/configure_chat.js` | 138 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/configure_chat.php` | 137 lines, ~4 SQL; login |  |  |  |  | todo |
| `werewolf/configure_chat_functions.php` | 622 lines, ~33 SQL; login |  |  |  |  | todo |
| `werewolf/configure_physics.js` | 246 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/configure_physics.php` | 282 lines, ~4 SQL; login |  |  |  |  | todo |
| `werewolf/configure_physics_functions.php` | 2017 lines, ~124 SQL; login |  |  |  |  | todo |
| `werewolf/create_a_game.php` | 191 lines, ~2 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/delete_game.php` | 69 lines, ~3 SQL; login |  |  |  |  | todo |
| `werewolf/edit_game.js` | 673 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `werewolf/edit_game.php` | 638 lines, ~57 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/edit_game_functions.php` | 906 lines, ~40 SQL; login |  |  |  |  | todo |
| `werewolf/editgame_userguide.html` | 208 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/export_physics.php` | 46 lines, ~2 SQL; login |  |  |  |  | todo |
| `werewolf/freshen_cache.php` | 47 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/gCal_guide.php` | 83 lines, ~3 SQL; login |  |  |  |  | todo |
| `werewolf/game_action.php` | 238 lines, ~20 SQL; login |  |  |  |  | todo |
| `werewolf/game_chat.js` | 383 lines, ~0 SQL; GeekMail, acting GET link? |  |  |  |  | todo |
| `werewolf/game_chat.php` | 266 lines, ~4 SQL; login |  |  |  |  | todo |
| `werewolf/game_chat_functions.php` | 611 lines, ~30 SQL; login, GeekMail |  |  |  |  | todo |
| `werewolf/game_order_assistant.php` | 111 lines, ~6 SQL; login |  |  |  |  | todo |
| `werewolf/geekmail.php` | 18 lines, ~0 SQL; login, BGG, GeekMail |  |  |  |  | todo |
| `werewolf/geekmail_chat.php` | 71 lines, ~6 SQL; login, BGG, GeekMail |  |  |  |  | todo |
| `werewolf/get_game_chat.php` | 142 lines, ~5 SQL; login |  |  |  |  | todo |
| `werewolf/get_user_post.php` | 130 lines, ~5 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/google_calendar_functions.php` | 31 lines, ~2 SQL |  |  |  |  | todo |
| `werewolf/googlea8c64e96c7eb1c31.html` | 1 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/import_physics.php` | 49 lines, ~2 SQL; login |  |  |  |  | todo |
| `werewolf/index.php` | 34 lines, ~0 SQL; login |  |  |  |  | todo |
| `werewolf/logout.php` | 25 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/menu.php` | 87 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `werewolf/missing_warning.php` | 52 lines, ~3 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/mod_control.js` | 102 lines, ~0 SQL; acting GET link? |  |  |  |  | todo |
| `werewolf/move_to_signup.php` | 137 lines, ~3 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/mystuff.php` | 41 lines, ~1 SQL; login |  |  |  |  | todo |
| `werewolf/password.php` | 59 lines, ~1 SQL; login |  |  |  |  | todo |
| `werewolf/players/add_profile.php` | 123 lines, ~4 SQL; login |  |  |  |  | todo |
| `werewolf/players/edit_profile.js` | 62 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/players/edit_profile.php` | 141 lines, ~4 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/players/edit_profile_functions.php` | 66 lines, ~3 SQL; BGG |  |  |  |  | todo |
| `werewolf/players/show_played_with.php` | 77 lines, ~4 SQL; login |  |  |  |  | todo |
| `werewolf/players/show_player_profile.php` | 166 lines, ~5 SQL; login, BGG, GeekMail |  |  |  |  | todo |
| `werewolf/players/show_player_stats.php` | 311 lines, ~18 SQL; login, BGG, GeekMail |  |  |  |  | todo |
| `werewolf/players/show_user_games_modded.php` | 166 lines, ~5 SQL; login |  |  |  |  | todo |
| `werewolf/players/show_user_games_played.php` | 327 lines, ~8 SQL; login |  |  |  |  | todo |
| `werewolf/pm_players.php` | 54 lines, ~1 SQL; login, BGG, GeekMail |  |  |  |  | todo |
| `werewolf/process_physics.php` | 58 lines, ~2 SQL; login |  |  |  |  | todo |
| `werewolf/ranks.php` | 74 lines, ~2 SQL; login |  |  |  |  | todo |
| `werewolf/replace.php` | 114 lines, ~10 SQL; login, BGG, GeekMail |  |  |  |  | todo |
| `werewolf/schedule_a_game.php` | 122 lines, ~4 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/secrecy_pledge.html` | 142 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/send_geekmail.php` | 45 lines, ~0 SQL; login, BGG, GeekMail |  |  |  |  | todo |
| `werewolf/setup.php` | 16 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/show_active.php` | 57 lines, ~2 SQL |  |  |  |  | todo |
| `werewolf/show_game_stats.php` | 643 lines, ~17 SQL; login, BGG, GeekMail, acting GET link? |  |  |  |  | todo |
| `werewolf/show_game_tally.php` | 98 lines, ~5 SQL; login |  |  |  |  | todo |
| `werewolf/show_game_tally_inverted.php` | 93 lines, ~5 SQL; login |  |  |  |  | todo |
| `werewolf/show_game_votes.php` | 142 lines, ~6 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/show_game_votes_json.php` | 70 lines, ~3 SQL; login |  |  |  |  | todo |
| `werewolf/show_game_votes_xml.php` | 90 lines, ~3 SQL; login |  |  |  |  | todo |
| `werewolf/show_games.php` | 25 lines, ~0 SQL; login |  |  |  |  | todo |
| `werewolf/show_ranks.php` | 52 lines, ~2 SQL |  |  |  |  | todo |
| `werewolf/sign_me_up.php` | 153 lines, ~7 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/signup.php` | 101 lines, ~3 SQL; login, BGG, GeekMail |  |  |  |  | todo |
| `werewolf/social/.htaccess` | 9 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/social/index.php` | 72 lines, ~3 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/social/new_social.php` | 59 lines, ~1 SQL; login |  |  |  |  | todo |
| `werewolf/social/new_user.php` | 100 lines, ~5 SQL; login |  |  |  |  | todo |
| `werewolf/social/site.php` | 61 lines, ~2 SQL; login |  |  |  |  | todo |
| `werewolf/social/user.php` | 67 lines, ~2 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/stats/index.php` | 172 lines, ~2 SQL; login |  |  |  |  | todo |
| `werewolf/timer.php` | 25 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/timezone_functions.php` | 151 lines, ~4 SQL |  |  |  |  | todo |
| `werewolf/timezones.php` | 44 lines, ~0 SQL; login |  |  |  |  | todo |
| `werewolf/vote_tally.php` | 73 lines, ~5 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/voteviewer/index.html` | 834 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/voteviewer/voteviewer.js` | 1386 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `werewolf/wolfy_awards.php` | 86 lines, ~4 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/wotw.php` | 65 lines, ~3 SQL; login, BGG |  |  |  |  | todo |

## Mobile API (werewolf/api/)

The new routes drop `.php` (`/api/me.php` → `/api/me`) and keep every JSON shape. Web and mobile both use them, and the new mobile build ships in the same merge. nginx maps the old `.php` paths to the new ones for a while, so phones still running a cached older copy of the app keep working.

| Id | Measured | What it does | Permissions | Side effects | New home | Status |
|---|---|---|---|---|---|---|
| `werewolf/api/.htaccess` | 5 lines, ~0 SQL | Blocks direct requests to the shared `_*.php` files. | Nobody | None | Dropped: Fastify serves only declared routes. | described |
| `werewolf/api/_bootstrap.php` | 115 lines, ~0 SQL; login | Start of every JSON endpoint: JSON headers and `Cache-Control: no-store`; JSON errors (`{error, message}`: 400/401/403/405/429/500); allowed methods with `Allow`; CSRF for every non-GET (not cross-site, plus `X-Cassy-Request: 1`); the logged-in user (a blocked user is logged out, 401 `blocked`); sets `$uid`/`$level` so the site's permission checks apply; reads the JSON body. | Login by default; endpoints can opt out | Logs out blocked users | Fastify core: the error handler (same `{error, message}` bodies and statuses), the CSRF hook, the auth hook (request.user), zod body/query validation, `no-store` on `/api`. | described |
| `werewolf/api/_chat.php` | 133 lines, ~3 SQL; login | Shared chat API helpers: room access (game chat allowed, room readable, and the read window; moderators who aren't members and Finished games read the whole room); the listed rooms (your rooms plus every room of a game you moderate, In Progress or a sub-thread of one); a message as the app's `ChatMessage` (no user ids; `from` = me/cassy/player; avatar only under the author's own name, never under an alias or hidden); the post limit (room's, else yours). Cassandra is user 306; the hidden alias is `<!-- invis -->`. | See `permissions.php` and `chat_rules.php` | None | server/lib/chat (`roomAccess`, `listedRooms`, `toChatMessage`, `postLimit`) + procedures `chat_listed_rooms`, `chat_post_limit`. The "no ids, no avatar under an alias" rules get their own tests. | described |
| `werewolf/api/chat_messages.php` | 36 lines, ~0 SQL; login | `GET ?room_id=N[&before=ID]`: up to 100 messages you may read, oldest first; `before` pages back. A missing room and a forbidden one get the same 403. | Room readers (`chat_room_access`) | None | `GET /api/chat/rooms/:id/messages?before=` → procedure `chat_window_messages`. Same JSON. | described |
| `werewolf/api/chat_phases.php` | 53 lines, ~2 SQL; login | `GET ?room_id=N`: when each phase of the room's game began (from `Game_day_log`, Night 0 left out), for the Day/Night labels in chat. A sub-thread with no log uses its parent's. | Room readers | None | `GET /api/chat/rooms/:id/phases` → procedure `game_phase_log` (with the sub-thread fallback). Same JSON. | described |
| `werewolf/api/chat_read.php` | 24 lines, ~0 SQL; login | `PUT {room_id}`: mark a room read (last view = now, or when your window closed). Nothing changes for a moderator who isn't a member. | Room readers | `Chat_users.last_view` | `POST /api/chat/rooms/:id/read` (every action is a POST) → procedure `chat_mark_read`. | described |
| `werewolf/api/chat_rooms.php` | 55 lines, ~0 SQL; login | `GET`: your chat rooms in games In Progress (and their sub-threads), plus every room of games you moderate. Each room: game, name, visible members (no ids; `mine` marks you), your alias, masked, last view, can post and why not, post limit, unread count, last message. | Logged in; each room checked with `chat_room_access` | None | `GET /api/chat/rooms` → procedures `chat_listed_rooms`, `chat_visible_members`, `chat_unread_count`, `chat_post_refusal`. Same JSON. | described |
| `werewolf/api/chat_send.php` | 62 lines, ~0 SQL; login | `POST {room_id, text}`: post a message. Chat markup to HTML, then `safe_html` (only `<a>`), at most 65,535 bytes; checks the refusal before and after posting; counts down post limits; marks the room read. Returns the stored message and the post limit; a refusal is 403 with a `reason`. | Room members allowed to post (`chat_post_refusal`) | `Chat_messages` insert; post-limit counters (triggers lock at 0); `Chat_users.last_view` | `POST /api/chat/rooms/:id/messages` → server/lib/chat + procedure `chat_post` (insert and count down in one transaction). Same JSON. | described |
| `werewolf/api/chat_updates.php` | 85 lines, ~2 SQL; login | `GET ?after=ID`: new messages in all your rooms since message ID, polled every 1 s (open room), 5 s (room list) or 30 s (elsewhere). `after=0` returns only `latest_id`; more than 200 waiting returns `more: true` (the app reloads). Each message is checked against your read window; messages posted while the request runs wait for the next poll. | Logged in; each room checked | None | `GET /api/chat/updates?after=` → procedure `chat_updates(user, after, asked_at)`. The busiest endpoint, so it gets its own timing check after the port. Same JSON. | described |
| `werewolf/api/game_actions.php` | 118 lines, ~1 SQL; login | Your game orders in one game. `GET ?game_id`: what you may do now (actions, targets, rooms, today's orders, history, locked, alive). `POST {game_id, desc, target_id?, text?, room_ids?, cancel?}`: submit or cancel, returning the new state and the chat posts it made. `PUT {game_id, locked}`: lock or unlock for the day. Refusals: 403 + `reason`. | A current player (`is_current_player`) in a game In Progress | `Game_orders` insert, chat posts to the chosen rooms, `Players.ga_lock` | `GET /api/games/:id/orders`, `POST /api/games/:id/orders`, `POST /api/games/:id/orders/lock` → server/lib/orders. Same JSON. | described |
| `werewolf/api/games.php` | 114 lines, ~4 SQL; login | `GET`: the games In Progress (or sub-threads of one) where you hold a living seat, each with number, title, parent title, thread, moderators, phase and day, the next deadline (a sub-thread without times uses its parent's), auto vote tally setting, the day's tally grouped by votee, and your order status. | Logged in (your own seats only) | None | `GET /api/games/mine` → procedures `games_for_player`, `game_auto_dusk`, `game_moderator_names`, `game_tally_day` + server/lib/deadlines. Same JSON. | described |
| `werewolf/api/login.php` | 35 lines, ~0 SQL; login | `POST {name, password, remember}`: the site's login (`auth_attempt_login`). Answers the user (`{id, name, avatar}`); 401 `bad_credentials` (the same for an unknown user and a wrong password), 403 `blocked`, 429 `throttled` with Retry-After. | Anyone; refused when cross-site | Token, cookie, `Auth_attempts` | `POST /api/login`: the one central login for web and mobile (server/auth). Same JSON. | described |
| `werewolf/api/logout.php` | 10 lines, ~0 SQL | `POST`: log this browser out (same as the site's `/logout.php`, including forgetting the saved BGG password). Works when already logged out. | Anyone | Deletes the token and cookies | `POST /api/logout` (server/auth). Same JSON. | described |
| `werewolf/api/me.php` | 8 lines, ~0 SQL | `GET`: who is logged in (`{id, name, avatar}`), 401 when nobody. | Logged in | None | `GET /api/me` (server/auth + procedure `avatar_get`). The web app's router guard uses it too. Same JSON. | described |
| `werewolf/api/signups.php` | 88 lines, ~3 SQL; login | `GET`: games in Sign-up: moderators, signed / max, start date, starts-when-full, full since, complexity, whether you're in, automod, speed, the first dusk and dawn as exact times (Standard) or the day and night lengths in minutes (Fast). | Logged in | None | `GET /api/signups` → procedure `signups_list(user)`. Adds `stale_reason` (from `game_stale_reason`), so the app's own copy of the stale rule goes away; otherwise the same JSON. | described |

## Static assets and vendored code

| Id | Measured | What it does | Permissions | Side effects | New home | Status |
|---|---|---|---|---|---|---|
| `werewolf/automod/rulesets/*` | 96 text files | Automod rule sets, one per template (seeded copy; prod's live copies sit in the automod_rulesets volume) |  |  |  | todo |
| `werewolf/images/*` | 32 images | Site images |  |  |  | todo |
| `werewolf/assets/images/*` | 2 images | Site images |  |  |  | todo |
| `werewolf/tools/shamir/vendor/**` | vendored library | shamir-secret-sharing 0.0.4, used by tools/shamir |  |  |  | todo |
| `werewolf/assets/.htaccess` | 10 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/css/application.css` | 14 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/css/bgg.css` | 844 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/css/components/games.css` | 21 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/css/hint.css` | 30 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/css/layout/announcement.css` | 39 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/css/layout/base.css` | 26 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/css/layout/footer.css` | 33 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/css/layout/menu.css` | 54 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/css/mycss.css` | 10 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/css/styles.css` | 212 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/css/themes/matrix.css` | 13 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/js/.htaccess` | 7 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/js/ajax.js` | 55 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/js/color_picker.js` | 660 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/js/hint.js` | 85 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/js/remote_call.js` | 84 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/assets/js/validation.js` | 350 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/favicon.ico` | 3 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/src/Games/Games.php` | 267 lines, ~13 SQL; login |  |  |  |  | todo |
| `werewolf/templates/games/list.php` | 34 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/templates/games/recent.php` | 230 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/templates/shared/_funding_message.php` | 25 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/templates/shared/footer.php` | 49 lines, ~0 SQL; BGG |  |  |  |  | todo |
| `werewolf/templates/shared/header.php` | 11 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/tools/aes/index.html` | 1165 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/tools/bookmarklets/index.php` | 25 lines, ~0 SQL; login |  |  |  |  | todo |
| `werewolf/tools/bookmarklets/vote.js` | 13 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/tools/rsa/index.html` | 101 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/tools/rsa/rsa.js` | 149 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/tools/shamir/index.html` | 76 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/tools/shamir/shamir.js` | 119 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/votelog.dtd` | 17 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/voteviewer/voteviewer.css` | 184 lines, ~0 SQL |  |  |  |  | todo |

## Shared PHP libraries (werewolf/php/)

| Id | Measured | What it does | Permissions | Side effects | New home | Status |
|---|---|---|---|---|---|---|
| `werewolf/php/.htaccess` | 4 lines, ~0 SQL | Blocks direct web requests to the library folder (403). | Nobody | None | Dropped: nginx serves only the `web/` build, static files and `/api`; server code is never under a web root. | described |
| `werewolf/php/accesscontrol.php` | 193 lines, ~0 SQL; login | Included by every logged-in page. Handles the login form POST (`uname`, `pwd`, `remember`) through `auth_attempt_login()`, then a 303 redirect to `request_path()` (the #168 fix). Shows the login form, Access Denied, Too Many Logins (429 + Retry-After) or the blocked page. Sets `$uid`, `$username`, `$level`. Converts the old BGG cookie. Enforces CSRF on every logged-in POST. `checkLevel($level, $n)` gates a page to levels 1..n; `upgrading()` shows "being upgraded" to everyone but level 1. | Logged in, levels 1–3. Level 0 is logged out and shown the blocked page. | Login cookie and `Remember_tokens` (through auth.php), `Auth_attempts`, BGG cookie rewrite | Central login: the Fastify auth hook and `/api/login` (server/auth), plus the web login dialog and router guard. Route meta `{ login, maxLevel }` replaces `checkLevel()`. `upgrading()` is dropped. | described |
| `werewolf/php/auth.php` | 418 lines, ~12 SQL; login | The login rules. Verifies passwords: bcrypt, plain MD5 and `md5bcrypt$`, re-hashed on login. Login throttle: 10 failures per IP or 20 per user in 15 min. Tokens in `__Host-cassy_auth` (`selector.validator`, only a SHA-256 of the validator stored; Permanent Login 365 days, otherwise a session cookie with a 30-day row). Also: logout, log out everywhere, keep this login after a password change, new-password rules (≥ 8 chars, ≤ 72 bytes, not the user name), the old `cassy_uid`/`cassy_pwd` upgrade until 2027-12-01, and the user id in the access log (`apache_note`). | Anyone (login); the logged-in user (own password, logout) | `Users.password` re-hash, `Remember_tokens` insert/delete, `Auth_attempts`, cookies | server/auth: exact TS port, same cookie name, token format and hash formats (bcrypt library). Procedures: `auth_user_by_name`, `auth_token_insert`, `auth_user_for_selector`, `auth_token_delete`, `auth_tokens_revoke_user`, `auth_set_password`, `auth_token_persistent`. The user id goes into Fastify's request log instead of `apache_note`. Tests use real hashes and cookies from the VM data. | described |
| `werewolf/php/avatar.php` | 225 lines, ~5 SQL; BGG, files | Players' BGG avatars kept on our server. Looks up the user with the BGG XML API (Bearer `BGG_API_TOKEN`), downloads only from `geekdo-static.com` (2 MB cap), and saves a 128 px square WebP named `<uid>-<bgg avatar id>.webp` in `/var/lib/cassy-avatars`. Stores the name in `Bio.avatar`; refresh and sweep. `avatar_http_get()` is the shared BGG GET with the required User-Agent. | Callers decide: the player's own profile ("Refresh from BGG"); the daily job | Files in the avatars volume; `Bio` insert/update | server/lib/bgg (one HTTP client, exact UA) + server/lib/avatars. Resize with an image library (to choose in phase 6). Used by `POST /api/profile/avatar/refresh` and jobs/avatars. Procedures `avatar_get`, `avatar_set`, `avatar_list_named`, `avatar_clear_old_values`. nginx serves `/avatars/`. | described |
| `werewolf/php/bgg.php` | 280 lines, ~5 SQL; login, BGG, GeekMail | The `BGG` class runs the `bin/bgg/*.pl` scripts with `exec()` (log in, reply, edit post, create thread, GeekMail, user check, fetch thread/articles). `bgg_user_name()` uses the XML API. `edit_playerlist_post()` sets `Games.full_since` and edits Cassandra's sign-up post in the thread. `notify_moderator()` GeekMails the moderators the new player list. Remember-BGG-password helpers for forms, `bgg_html()`, and `geekmail_form()` (HTML). | Callers decide; posts go out as Cassandra (`BGG_USERNAME`) or as the user with their BGG password | BGG posts, edits, new threads, GeekMail; `Games.full_since` | server/lib/bgg: TS client for `api.geekdo.com` and the XML API, replacing the Perl. Player-list post and moderator GeekMail → server/lib/signups (called after join, leave and moderator changes). `geekmail_form()` → web `GeekMailForm` component. Procedures `game_player_names`, `game_moderator_names`, `game_set_full_since`. | described |
| `werewolf/php/bgg_cookie.php` | 137 lines, ~0 SQL; login, BGG | "Remember BGG password": the password is kept only in the browser, in `__Host-cassy_bgg` (365 days), encrypted with XChaCha20-Poly1305 under `CASSY_COOKIE_KEY`, and bound to the Cassy user id. Converts the old plaintext `bgg_password` cookie until 2027-12-01. Without a valid key nothing is saved. | The logged-in user's own cookie | Cookies only (never the database) | server/auth/bggCookie on Node's built-in crypto (AES-256-GCM, random nonce, same user-id binding), as a new cookie version `v2`. Todd's decision, 2026-12-22: old `v1` XChaCha cookies are deleted when seen, so a saved BGG password is typed once more after rollout. Used by: sign-up ("I signed up" post), GeekMail as the player (geekmail, pm_players, send_geekmail, geekmail_chat) and the admin automod post. | described |
| `werewolf/php/chat_rules.php` | 243 lines, ~14 SQL | The game chat rules, shared by the chat pages and the mobile API. Why a user can't post (not a member, room or member locked, read window closed, game finished, not started and not a moderator). Each member's read window. Messages inside a window, visible members, unread counts. Posting (counts down post limits; the `Chat_rooms_bu`/`Chat_users_bu` triggers lock at 0), mark read, mark all read, and chat markup. | Room members inside their window; the game's moderators; see `permissions.php` | `Chat_messages` insert, `Chat_users` counters and last-read, `Chat_rooms` counters (triggers) | server/lib/chat + procedures `chat_post_refusal`, `chat_read_window`, `chat_window_messages`, `chat_visible_members`, `chat_unread_count`, `chat_post`, `chat_mark_read`, `chat_mark_all_read`. Markup → shared (with `chatFormat.ts`). | described |
| `werewolf/php/common.php` | 652 lines, ~24 SQL; login | Included by nearly every page, and connects to the database on include. Contents: the page cache (`init_cache()`: Cache_Lite in the shared `page_cache` volume); the `error()` page; player and profile link builders; `get_game()`, a game as an HTML snippet (num, title, complexity, full, posts, moderators, in-game, new chat, replacement needed); time dropdowns and `time_24()`; `is_moderator()`, `is_player()`; a player's own game comment (get/set per seat); `current_seat_occupant()`; `get_enum_array()` (reads a column's ENUM); `create_dropdown()`; `safe_html()`, a DOM allowlist sanitizer with URL-scheme and calendar-src checks; page header and footer; not-found pages; `played_with_counts()`; `run_asynch()` (Windows COM, dead code). | Mixed; comment setters use the logged-in user only | `Players.user_comment` / `Replacements.rep_comment` updates; page cache files | Split up. `safe_html()` → server/lib/safeHtml (sanitize when saving, same allowlist). Link and snippet builders → web components (`PlayerLink`, `GameLink`, `GameSummary`, `TimeSelect`). Data → procedures (`game_summary`, `own_comment_get`/`set`, `seat_occupant`, `played_with_counts`). ENUM lists → shared zod enums. Page cache dropped (static app + Pinia cache). `run_asynch()` dropped (dead). | described |
| `werewolf/php/compat/Cache/Lite.php` | 115 lines, ~0 SQL; files | Minimal stand-in for PEAR Cache_Lite: a file-based cache (get, save, remove, clean) used for the front page lists and per-game rows; 18 files call it. | None | Files in `/var/cache/cassy-pages` | Dropped: pages are no longer rendered on the server, and the browser caches data in Pinia. If a slow procedure needs a cache later, add an in-memory one in api. The cache-clearing calls in game code go too. | described |
| `werewolf/php/compat/HTML/Table.php` | 193 lines, ~0 SQL | Minimal stand-in for PEAR HTML_Table, used by 6 pages to build tables. | None | None | Dropped: Vuetify `v-data-table` with the classic theme. | described |
| `werewolf/php/csrf.php` | 117 lines, ~0 SQL; login | Stops other sites from submitting Cassy forms. Refuses requests the browser labels cross-site (`Sec-Fetch-Site`, `Origin`). Proof of a Cassy page: an HMAC token of the login's secret (form field `csrf`, `csrf_query()` for acting GET links, `csrf_js()`), or the `X-Cassy-Request: 1` header from Cassy's JavaScript. `csrf_require()` guards pages that act on GET. Refusals get a 403 "This form expired" page. | Applies to every logged-in POST and acting GET | None (refuses) | Fastify hook: every non-GET needs `X-Cassy-Request: 1` and must not be cross-site; login posts are refused when cross-site. Tokens and acting GET links are dropped: every action is a POST from the app. | described |
| `werewolf/php/db.php` | 75 lines, ~0 SQL | Connects with env settings (charset utf8). A database outage answers 503 + Retry-After: 120. `dbGetResult()` runs raw SQL; `db_query()` runs with `?` placeholders; `quote_smart()` escapes and quotes values. | None | None | server/db `callProc()` on a mysql2 pool (utf8mb4), plus a 503 + Retry-After handler. Raw SQL and `quote_smart()` are dropped. | described |
| `werewolf/php/escape.php` | 57 lines, ~0 SQL | `self_url()`, `request_path()` (a safe local path: keeps `/game/N` for the login redirect, #168), `request_url()`, `js_value()` (a PHP value as a safe JS literal). | None | None | Dropped: Vue escapes its output, and the router guard keeps the current route through a login. | described |
| `werewolf/php/game_cancel.php` | 52 lines, ~2 SQL; BGG | Cancels a game in Sign-up (only one of two racing requests wins), clears its page-cache entries, and edits Cassandra's sign-up post to "This game has been canceled." Called by `cancel_game.php` (moderator) and the stale-game job. | Caller decides (a moderator of the game; the job) | `Games.status = 'Canceled'`; BGG post edit | Procedure `game_cancel` (returns whether it canceled) + server/lib/games `cancelGame()`, used by `POST /api/games/:id/cancel` and jobs/staleGames. | described |
| `werewolf/php/game_day_log.php` | 31 lines, ~2 SQL | Logs a phase set by hand on the game page in `Game_day_log` (only when phase or day changes; the first time per phase is kept). | Caller decides (game editor) | `Game_day_log` insert | Inside procedure `game_set_phase` (log, then update the game). | described |
| `werewolf/php/game_deadlines.php` | 112 lines, ~0 SQL | When the current phase ends: automod's next deadline, Fast games (last phase change + day or night length), or Standard games (next day-kill or night-action time, on `Auto_dusk` days). Times are America/Chicago; a deadline up to 6 hours past still counts while the phase hasn't changed. `api_time()` gives UTC ISO. | None (pure logic) | None | server/lib/deadlines (exact port, `bin/test_game_deadlines.php` ported to Vitest). The API sends the result, so web and mobile show the same. | described |
| `werewolf/php/game_orders.php` | 380 lines, ~9 SQL | The game order rules, shared by the chat order form, `game_action.php` and `api/game_actions.php`. Finds the player's seat (a replacement uses the replaced seat), allowed actions, targets, rooms, current orders, history, what can be canceled, and status. Submits an order after checking every choice; sets the order lock. | A current player (`is_current_player`) in a game In Progress, alive and not locked | `Game_orders` insert, `Players.ga_lock` | server/lib/orders + procedures `order_seat`, `order_targets`, `order_rooms`, `order_current`, `order_history`, `order_submit`, `order_set_lock`. Endpoints as in the mobile API. | described |
| `werewolf/php/mobile_device_detect.php` | 178 lines, ~0 SQL | Third-party mobile browser detection. Included by `accesscontrol.php` but never called. | None | None | Dropped (unused). | described |
| `werewolf/php/mysql_compat.php` | 118 lines, ~0 SQL | Re-creates the 13 old `mysql_*` functions on mysqli so legacy code runs on PHP 8.5. | None | None | Dropped. | described |
| `werewolf/php/permissions.php` | 221 lines, ~7 SQL; login | Who may see or change a game's data, following the secrecy pledge. Covers: ids from the browser (`perm_id`); logged in and not blocked; a game's effective status (a sub-thread takes its parent's); moderator; may edit a game (moderator, or level 1–2 once Finished; nobody once Canceled); may close a game (level 1, In Progress only); the game a chat room or physics record belongs to; participant (moderator, player, replacement or replaced; sub-threads include the parent); current player; may use game chat (participants, anyone once Finished); may read a chat room (members, editors, anyone once Finished). Plus the `require_*` page guards. | Defines the rules | None | server/lib/permissions: an exact port, tested as the 66-function matrix. Procedures `perm_game`, `perm_is_moderator`, `perm_record_game`, `perm_game_family`, `perm_player_types`, `perm_chat_member`. | described |
| `werewolf/php/remote_call.php` | 247 lines, ~0 SQL; login | Remote calls: a page's JavaScript runs a PHP function of that page (POST `aa_afunc=call`, `aa_sfunc`, `aa_sfunc_args[]`) and gets JSON or text back. 50 functions, each with a rule in the permission map (built from the `permissions.php` checks; `self` rules swap in the logged-in user's id). `init()` prints the script tag. | Per function (see the `rpc:` rows) | Whatever the function does | Dropped as a mechanism: each `rpc:` row becomes a typed `/api` endpoint, and its rule moves into that endpoint's permission check and tests. | described |
| `werewolf/php/stale.php` | 43 lines, ~1 SQL | The stale sign-up rule as SQL: a dated game 3 days past its start; a starts-when-full game full for 30 days; one open for 365 days. Automod games never go stale. Used by the stale job and the front page; the mobile app repeats the rule in `signups.ts`. | None | None | Stored function `game_stale_reason(game_id)`, used by the sign-up procedures. The API sends the reason, so the mobile copy of the rule goes away. | described |
| `werewolf/php/throttle.php` | 55 lines, ~4 SQL; GeekMail | Rate limits counted in `Auth_attempts`: how long to wait, record an attempt, clear after success (rows older than a day are deleted). Used for login and for sign-up password GeekMails. | None | `Auth_attempts` insert/delete | server/lib/throttle + procedures `throttle_wait`, `throttle_record`, `throttle_clear`. Same limits. | described |

## Database objects

| Id | Measured | What it does | Permissions | Side effects | New home | Status |
|---|---|---|---|---|---|---|
| `function:Get_name` |  |  |  |  |  | todo |
| `function:Get_name_phys` |  |  |  |  |  | todo |
| `function:Get_tally` |  |  |  |  |  | todo |
| `function:LEVENSHTEIN` |  |  |  |  |  | todo |
| `function:get_non_voters` |  |  |  |  |  | todo |
| `function:get_non_voters_count` |  |  |  |  |  | todo |
| `function:split` |  |  |  |  |  | todo |
| `trigger:Chat_rooms_bd` |  |  |  |  |  | todo |
| `trigger:Chat_rooms_bu` |  |  |  |  |  | todo |
| `trigger:Chat_users_bi` |  |  |  |  |  | todo |
| `trigger:Chat_users_bu` |  |  |  |  |  | todo |
| `trigger:Games_ai` |  |  |  |  |  | todo |
| `trigger:Games_au` |  |  |  |  |  | todo |
| `trigger:Games_bd` |  |  |  |  |  | todo |
| `trigger:Games_bu` |  |  |  |  |  | todo |
| `trigger:Moderators_ai` |  |  |  |  |  | todo |
| `trigger:Players_ad` |  |  |  |  |  | todo |
| `trigger:Replacements_ai` |  |  |  |  |  | todo |
| `trigger:Votes_bi` |  |  |  |  |  | todo |
| `view:Moderators_active` |  |  |  |  |  | todo |
| `view:Players_active` |  |  |  |  |  | todo |
| `view:Players_all` |  |  |  |  |  | todo |
| `view:Players_r` |  |  |  |  |  | todo |
| `view:Players_result` |  |  |  |  |  | todo |
| `view:Tally_display_inverted` |  |  |  |  |  | todo |
| `view:Tally_display_lhlv` |  |  |  |  |  | todo |
| `view:Tally_display_lhv` |  |  |  |  |  | todo |
| `view:Tally_votes` |  |  |  |  |  | todo |
| `view:Users_game_all` |  |  |  |  |  | todo |
| `view:Users_game_ranks` |  |  |  |  |  | todo |
| `view:Users_game_totals` |  |  |  |  |  | todo |
| `view:Users_modded_ranks` |  |  |  |  |  | todo |
| `view:Users_modded_totals` |  |  |  |  |  | todo |
| `view:Users_result_count` |  |  |  |  |  | todo |
| `view:Users_result_side_count` |  |  |  |  |  | todo |
| `view:Users_series_result` |  |  |  |  |  | todo |
| `view:Votes_log` |  |  |  |  |  | todo |

## Remote calls (php/remote_call.php)

| Id | Measured | What it does | Permissions | Side effects | New home | Status |
|---|---|---|---|---|---|---|
| `rpc:broadcast_form` |  |  |  |  |  | todo |
| `rpc:calcTime` |  |  |  |  |  | todo |
| `rpc:change_dawn_reset` |  |  |  |  |  | todo |
| `rpc:clear_editSpace` |  |  |  |  |  | todo |
| `rpc:delete_chat_room` |  |  |  |  |  | todo |
| `rpc:delete_exit` |  |  |  |  |  | todo |
| `rpc:delete_item` |  |  |  |  |  | todo |
| `rpc:delete_item_temp` |  |  |  |  |  | todo |
| `rpc:delete_loc` |  |  |  |  |  | todo |
| `rpc:display_add_dialog` |  |  |  |  |  | todo |
| `rpc:display_add_exits` |  |  |  |  |  | todo |
| `rpc:display_add_item_temps` |  |  |  |  |  | todo |
| `rpc:display_add_items` |  |  |  |  |  | todo |
| `rpc:display_add_locs` |  |  |  |  |  | todo |
| `rpc:display_add_players` |  |  |  |  |  | todo |
| `rpc:display_all` |  |  |  |  |  | todo |
| `rpc:display_chat` |  |  |  |  |  | todo |
| `rpc:display_chat_room` |  |  |  |  |  | todo |
| `rpc:display_edit_dialog` |  |  |  |  |  | todo |
| `rpc:display_edit_exits` |  |  |  |  |  | todo |
| `rpc:display_edit_item_temps` |  |  |  |  |  | todo |
| `rpc:display_edit_items` |  |  |  |  |  | todo |
| `rpc:display_edit_locs` |  |  |  |  |  | todo |
| `rpc:display_edit_players` |  |  |  |  |  | todo |
| `rpc:display_eye_dialog` |  |  |  |  |  | todo |
| `rpc:display_goa` |  |  |  |  |  | todo |
| `rpc:display_physics_tabs` |  |  |  |  |  | todo |
| `rpc:display_tabs` |  |  |  |  |  | todo |
| `rpc:edit_dialog` |  |  |  |  |  | todo |
| `rpc:eye_player` |  |  |  |  |  | todo |
| `rpc:getGame` |  |  |  |  |  | todo |
| `rpc:getPlayer` |  |  |  |  |  | todo |
| `rpc:get_stat` |  |  |  |  |  | todo |
| `rpc:list_chat_rooms` |  |  |  |  |  | todo |
| `rpc:list_exits` |  |  |  |  |  | todo |
| `rpc:list_item_temps` |  |  |  |  |  | todo |
| `rpc:list_items` |  |  |  |  |  | todo |
| `rpc:list_locs` |  |  |  |  |  | todo |
| `rpc:list_players` |  |  |  |  |  | todo |
| `rpc:lock_player` |  |  |  |  |  | todo |
| `rpc:lock_room` |  |  |  |  |  | todo |
| `rpc:reset_room` |  |  |  |  |  | todo |
| `rpc:reset_user` |  |  |  |  |  | todo |
| `rpc:room_edit_form` |  |  |  |  |  | todo |
| `rpc:room_list` |  |  |  |  |  | todo |
| `rpc:show_physics_tab` |  |  |  |  |  | todo |
| `rpc:show_tab` |  |  |  |  |  | todo |
| `rpc:timezone_chart` |  |  |  |  |  | todo |
| `rpc:update_comment` |  |  |  |  |  | todo |
| `rpc:vote_table` |  |  |  |  |  | todo |

## Old URLs (rewrites, redirects, aliases)

| Id | Measured | What it does | Permissions | Side effects | New home | Status |
|---|---|---|---|---|---|---|
| `url:/automod/template/(.*)` |  |  |  |  |  | todo |
| `url:/avatars/` |  |  |  |  |  | todo |
| `url:/chat/` |  |  |  |  |  | todo |
| `url:/competition/game/(.*)` |  |  |  |  |  | todo |
| `url:/competition/game/(.*)/(.*)` |  |  |  |  |  | todo |
| `url:/game/(.*)` |  |  |  |  |  | todo |
| `url:/game/(.*)/(.*)` |  |  |  |  |  | todo |
| `url:/game/(.*)/chat` |  |  |  |  |  | todo |
| `url:/game/(.*)/chat/room=(.*)` |  |  |  |  |  | todo |
| `url:/game/(.*)/chat/tab=(.*)` |  |  |  |  |  | todo |
| `url:/game/(.*)/tally` |  |  |  |  |  | todo |
| `url:/game/(.*)/tally_inverted` |  |  |  |  |  | todo |
| `url:/game/(.*)/votes` |  |  |  |  |  | todo |
| `url:/game/(.*)/votes/json` |  |  |  |  |  | todo |
| `url:/game/(.*)/votes/xml` |  |  |  |  |  | todo |
| `url:/m` |  |  |  |  |  | todo |
| `url:/m/` |  |  |  |  |  | todo |
| `url:/player/(.*)` |  |  |  |  |  | todo |
| `url:/player/(.*)/games_modded` |  |  |  |  |  | todo |
| `url:/player/(.*)/games_played` |  |  |  |  |  | todo |
| `url:/player/(.*)/with` |  |  |  |  |  | todo |
| `url:/player/(.*)/with/(.*)` |  |  |  |  |  | todo |
| `url:/profile/(.*)` |  |  |  |  |  | todo |
| `url:/show_games_missing_info.php` |  |  |  |  |  | todo |
| `url:/social/site/(.*)` |  |  |  |  |  | todo |
| `url:/social/user/(.*)` |  |  |  |  |  | todo |

