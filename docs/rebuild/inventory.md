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

| Id | Measured | What it does | Permissions | Side effects | New home | Status |
|---|---|---|---|---|---|---|
| `werewolf/api/.htaccess` | 5 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/api/_bootstrap.php` | 115 lines, ~0 SQL; login |  |  |  |  | todo |
| `werewolf/api/_chat.php` | 133 lines, ~3 SQL; login |  |  |  |  | todo |
| `werewolf/api/chat_messages.php` | 36 lines, ~0 SQL; login |  |  |  |  | todo |
| `werewolf/api/chat_phases.php` | 53 lines, ~2 SQL; login |  |  |  |  | todo |
| `werewolf/api/chat_read.php` | 24 lines, ~0 SQL; login |  |  |  |  | todo |
| `werewolf/api/chat_rooms.php` | 55 lines, ~0 SQL; login |  |  |  |  | todo |
| `werewolf/api/chat_send.php` | 62 lines, ~0 SQL; login |  |  |  |  | todo |
| `werewolf/api/chat_updates.php` | 85 lines, ~2 SQL; login |  |  |  |  | todo |
| `werewolf/api/game_actions.php` | 118 lines, ~1 SQL; login |  |  |  |  | todo |
| `werewolf/api/games.php` | 114 lines, ~4 SQL; login |  |  |  |  | todo |
| `werewolf/api/login.php` | 35 lines, ~0 SQL; login |  |  |  |  | todo |
| `werewolf/api/logout.php` | 10 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/api/me.php` | 8 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/api/signups.php` | 88 lines, ~3 SQL; login |  |  |  |  | todo |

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
| `werewolf/php/.htaccess` | 4 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/php/accesscontrol.php` | 193 lines, ~0 SQL; login |  |  |  |  | todo |
| `werewolf/php/auth.php` | 418 lines, ~12 SQL; login |  |  |  |  | todo |
| `werewolf/php/avatar.php` | 225 lines, ~5 SQL; BGG, files |  |  |  |  | todo |
| `werewolf/php/bgg.php` | 280 lines, ~5 SQL; login, BGG, GeekMail |  |  |  |  | todo |
| `werewolf/php/bgg_cookie.php` | 137 lines, ~0 SQL; login, BGG |  |  |  |  | todo |
| `werewolf/php/chat_rules.php` | 243 lines, ~14 SQL |  |  |  |  | todo |
| `werewolf/php/common.php` | 652 lines, ~24 SQL; login |  |  |  |  | todo |
| `werewolf/php/compat/Cache/Lite.php` | 115 lines, ~0 SQL; files |  |  |  |  | todo |
| `werewolf/php/compat/HTML/Table.php` | 193 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/php/csrf.php` | 117 lines, ~0 SQL; login |  |  |  |  | todo |
| `werewolf/php/db.php` | 75 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/php/escape.php` | 57 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/php/game_cancel.php` | 52 lines, ~2 SQL; BGG |  |  |  |  | todo |
| `werewolf/php/game_day_log.php` | 31 lines, ~2 SQL |  |  |  |  | todo |
| `werewolf/php/game_deadlines.php` | 112 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/php/game_orders.php` | 380 lines, ~9 SQL |  |  |  |  | todo |
| `werewolf/php/mobile_device_detect.php` | 178 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/php/mysql_compat.php` | 118 lines, ~0 SQL |  |  |  |  | todo |
| `werewolf/php/permissions.php` | 221 lines, ~7 SQL; login |  |  |  |  | todo |
| `werewolf/php/remote_call.php` | 247 lines, ~0 SQL; login |  |  |  |  | todo |
| `werewolf/php/stale.php` | 43 lines, ~1 SQL |  |  |  |  | todo |
| `werewolf/php/throttle.php` | 55 lines, ~4 SQL; GeekMail |  |  |  |  | todo |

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

