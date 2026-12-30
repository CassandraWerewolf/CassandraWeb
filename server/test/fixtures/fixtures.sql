-- Test data for the database tests (server/test/db). Loaded as root into a
-- fresh database built from sql/werewolf_schema.sql, werewolf_routines.sql
-- and werewolf_accounts.sql (server/scripts/prepare-test-db.sh).
--
-- Test_fixture_marker exists only in a test database: the tests that change
-- data refuse to run without it, and the read-only run on real data refuses
-- to run with it.
--
-- Games 10-40: game_delete (test/db/game_delete.test.ts).
-- Games 101-131: every rule of games_signups and game_stale_reason; dates
-- are relative to NOW(), so the expected results don't age.
-- Users 900-906: logging in (test/db/auth.test.ts).
-- Users 950-960, games 500-505: the permission matrix (test/db/permissions.test.ts).
-- Games 200-202: game_stale_reason's edges; 210-219: game_cancel and game_cancel_stale.
-- Users 306 (Cassandra), 970-983, games 520-523, rooms 620-632: the chat rules (test/db/chat.test.ts).
-- Users 1030-1037, games 540-551, rooms 670-672: the 5.2 lists (test/db/api-games.test.ts).
-- Users 1040-1049: names (test/db/users-names.test.ts).
-- Users 1050-1060, games 560-565, rooms 680-682: the game page (test/db/api-game.test.ts).
-- Users 1070-1079, games 570-578: players and their pages (test/db/api-players.test.ts).
-- Users 1080-1085, games 580-593, rooms 690-693: Fun Statistics (test/db/api-stats.test.ts).
-- Users 1090-1096, games 600-611 and 2950-2951, rooms 700-701: moderator tools, part one (test/db/api-moderation.test.ts).
-- Users 1097-1106, games 612-619, room 710: moderator tools, part two (test/db/api-seats.test.ts).
-- Users 1107-1118, games 620-628, rooms 711-720: chat room setup (test/db/api-chat-setup.test.ts).
-- Users 1120-1125: the admin pages (test/db/api-admin.test.ts).
-- Users 1130-1138, games 730-736, rooms 7360-7369: physics setup (test/db/api-physics.test.ts).
-- Users 1140-1145, games 740-744, rooms 7401 and 7440-7441: saved choices and player notes (test/db/api-prefs.test.ts).
-- Users 1160-1165, games 760-761, rooms 7600-7601: guests in chat rooms (test/db/api-guests.test.ts).
-- Users 2000-2999, games 2000-2999 and rooms 2000-2999: the jobs branch (rebuild/jobs,
-- phase 6; seats game * 100 + n, messages and posts room or game * 100 + n), in a
-- section of their own at the end, so the two branches merge without overlap.
-- Users 2001-2007, games 2001-2004: the vote scan (test/db/votes.test.ts).
-- Users 2016-2018, games 2006-2017: the post collector (test/db/collector.test.ts).
-- Users 2019-2025, games 2018-2021: the BGG outbox (test/db/bgg-outbox.test.ts).
-- Users 2026-2031, games 2022-2023: the vote scan across seat hand-overs (test/db/votes-handover.test.ts).

SET @skip_triggers = 1;

CREATE TABLE Test_fixture_marker (
  id tinyint unsigned NOT NULL PRIMARY KEY
) COMMENT='Only in test databases (server/test/fixtures/fixtures.sql)';
INSERT INTO Test_fixture_marker (id) VALUES (1);

-- ---------------------------------------------------------------------------
-- game_delete: users, and a game (10) with two sub-threads (11, 12) and rows
-- in every table that hangs off a game; a running game (20); a game (30) whose
-- location another game's player stands in; an old game (40) for the admin.
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (1,'Admin',1),(2,'Mod',3),(3,'P1',3),(4,'Outsider',3),(5,'Staff',2),(6,'P2',3);
INSERT INTO Roles (id, type) VALUES (1,'Villager');
INSERT INTO Wolfy_awards (id, award) VALUES (1,'Best');
INSERT INTO Games (id, title, status, thread_id, parent_game_id, deadline_speed, swf, start_date, max_players) VALUES
 (10,'Doomed','Sign-up',1010,NULL,'Standard','No',NOW() + INTERVAL 5 DAY,10),
 (11,'Sub A','Sub-Thread',1011,10,'Standard','No',NULL,NULL),
 (12,'Sub B','Sub-Thread',1012,11,'Standard','No',NULL,NULL),
 (20,'Running','In Progress',1020,NULL,'Standard','No',NOW() - INTERVAL 5 DAY,10),
 (30,'Trapped','Sign-up',1030,NULL,'Fast','Yes',NOW() - INTERVAL 2 DAY,8),
 (40,'AdminDel','Sign-up',1040,NULL,'Standard','Yes',NOW() - INTERVAL 400 DAY,12);
INSERT INTO Moderators (user_id, game_id) VALUES (2,10),(2,20),(2,30),(2,40);
INSERT INTO Chat_rooms (id, game_id, name) VALUES (100,10,'P1 mod chat'),(101,11,'Team');
INSERT INTO Item_templates (id, game_id, name, room_id) VALUES (260,10,'Key',101);
INSERT INTO Locations (id, game_id, name, room_id, subgame_id) VALUES (200,10,'Hall',100,NULL),(201,10,'Cellar',NULL,NULL),(210,20,'Gate',NULL,11),(300,30,'Trap room',NULL,NULL);
INSERT INTO Exits (id, game_id, name, template_id) VALUES (250,10,'Stairs',260);
INSERT INTO Loc_exits (loc_from_id, loc_to_id, exit_id) VALUES (200,201,250);
INSERT INTO Items (id, template_id, game_id, name, room_id) VALUES (270,260,10,'Key 1',100);
-- Seats (rebuild migration 21; seat ids here are game * 100 + n): P1's seat in
-- 10 and 40, P2's in 10 (later held by Outsider) and 20.
INSERT INTO Seats (id, game_id, modchat_id, loc_id) VALUES (1001,10,100,200),(1002,10,NULL,NULL),(2001,20,NULL,300),(4001,40,NULL,NULL);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (1001,10,3,1),(1002,10,6,1),(1002,10,4,2),(2001,20,6,1),(4001,40,3,1);
-- P1's seat has places in the mod chat and the sub-thread's room; the new
-- chat's rows too: a thread reply, a quote, an earlier version, a reaction,
-- a mention and read pointers.
INSERT INTO Chat_users (room_id, seat_id) VALUES (100,1001),(101,1001);
INSERT INTO Chat_messages (id, room_id, user_id, seat_id, message, thread_root_id, reply_to_id) VALUES
 (1101,100,2,NULL,'hi',NULL,NULL),(1102,101,3,1001,'yo',NULL,NULL),
 (1103,100,3,1001,'in a thread',1101,NULL),(1104,100,2,NULL,'quoting',NULL,1101);
INSERT INTO Chat_thread_reads (user_id, root_id, room_id, last_read_id) VALUES (3,1101,100,1103);
INSERT INTO Chat_message_edits (message_id, message) VALUES (1101,'hello');
INSERT INTO Chat_reactions (message_id, user_id, seat_id, emoji) VALUES (1101,3,1001,'👍');
INSERT INTO Chat_mentions (message_id, seat_id) VALUES (1104,1001);
INSERT INTO Chat_reads (user_id, room_id, last_read_id) VALUES (3,100,1104);
INSERT INTO Item_orders (user_id, game_id, item_id, kind) VALUES (3,10,270,'drop');
INSERT INTO Move_orders (user_id, game_id, exit_id) VALUES (3,10,250);
INSERT INTO Game_orders (user_id, game_id, `desc`, target_id, user_text, day) VALUES (3,10,'kill',6,'',0);
INSERT INTO Auto_dusk (game_id) VALUES (10);
INSERT INTO Physics_processing (game_id, frequency, minute, type) VALUES (10,'hourly',0,'item');
INSERT INTO CC_info (game_id, user_id) VALUES (10,2);
INSERT INTO Wolfy_games (award_id, game_id, award_post, year) VALUES (1,10,1,2026);
INSERT INTO Posts (article_id, game_id, user_id, time_stamp, text) VALUES (5001,11,3,NOW(),'vote P2'),(5002,11,6,NOW(),'hello');
INSERT INTO Votes (game_id, article_id, day, voter, votee, type, edited) VALUES (11,5001,1,3,6,'vote',0);
INSERT INTO Tally (game_id, day, voter, votee, vote_article, vote_count) VALUES (11,1,3,6,5001,1);
INSERT INTO Game_day_log (game_id, phase, day, article_id) VALUES (11,'day',1,5001);

-- ---------------------------------------------------------------------------
-- games_signups and game_stale_reason: one game per rule. Title prefixes:
-- F fast, S standard (start date), W starts when full.
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (7,'Zed',3),(8,'Amy',3);
INSERT INTO AM_template (id, owner_id, name, description, num_players) VALUES (1, 2, 'T', '', 6);
-- id, speed, swf, start, max, automod, players, moderators
INSERT INTO Games (id, title, status, thread_id, deadline_speed, swf, start_date, max_players, automod_id, full_since) VALUES
 (101,'F no window+','Sign-up',2101,'Fast','No',NOW() + INTERVAL 2 DAY,10,NULL,NULL),
 (102,'F no window old','Sign-up',2102,'Fast','No',NOW() - INTERVAL 5 DAY,10,NULL,NULL),
 (103,'F no far','Sign-up',2103,'Fast','No',NOW() + INTERVAL 600 DAY,10,NULL,NULL),
 (104,'F automod far','Sign-up',2104,'Fast','No',NOW() + INTERVAL 600 DAY,10,1,NULL),
 (105,'F swf fresh','Sign-up',2105,'Fast','Yes',NOW() - INTERVAL 10 DAY,10,NULL,NULL),
 (106,'F swf open stale','Sign-up',2106,'Fast','Yes',NOW() - INTERVAL 400 DAY,10,NULL,NULL),
 (107,'F no nomod','Sign-up',2107,'Fast','No',NOW() + INTERVAL 1 DAY,10,NULL,NULL),
 (108,'F no null date','Sign-up',2108,'Fast','No',NULL,10,NULL,NULL),
 (111,'S date soon','Sign-up',2111,'Standard','No',NOW() + INTERVAL 3 DAY,10,NULL,NULL),
 (112,'S date sooner','Sign-up',2112,'Standard','No',NOW() + INTERVAL 1 DAY,10,NULL,NULL),
 (113,'S date old','Sign-up',2113,'Standard','No',NOW() - INTERVAL 4 DAY,10,NULL,NULL),
 (114,'S automod nodate','Sign-up',2114,'Standard','No',NULL,10,1,NULL),
 (115,'S date nomod','Sign-up',2115,'Standard','No',NOW() + INTERVAL 2 DAY,10,NULL,NULL),
 (116,'S date same','Sign-up',2116,'Standard','No',NOW() + INTERVAL 1 DAY,10,NULL,NULL),
 (121,'W half','Sign-up',2121,'Standard','Yes',NOW() - INTERVAL 10 DAY,4,NULL,NULL),
 (122,'W full recent','Sign-up',2122,'Standard','Yes',NOW() - INTERVAL 10 DAY,2,NULL,NOW() - INTERVAL 5 DAY),
 (123,'W full stale','Sign-up',2123,'Standard','Yes',NOW() - INTERVAL 10 DAY,2,NULL,NOW() - INTERVAL 40 DAY),
 (124,'W open stale','Sign-up',2124,'Standard','Yes',NOW() - INTERVAL 400 DAY,6,NULL,NULL),
 (125,'W nomax','Sign-up',2125,'Standard','Yes',NOW() - INTERVAL 10 DAY,NULL,NULL,NULL),
 (126,'W nomod','Sign-up',2126,'Standard','Yes',NOW() - INTERVAL 10 DAY,3,NULL,NULL),
 (127,'W empty','Sign-up',2127,'Standard','Yes',NOW() - INTERVAL 10 DAY,8,NULL,NULL),
 (128,'W one of 3','Sign-up',2128,'Standard','Yes',NOW() - INTERVAL 10 DAY,3,NULL,NULL),
 (129,'W automod old','Sign-up',2129,'Standard','Yes',NOW() - INTERVAL 400 DAY,6,1,NULL),
 (130,'W one of 3 b','Sign-up',2130,'Standard','Yes',NOW() - INTERVAL 10 DAY,3,NULL,NULL),
 (131,'In progress','In Progress',2131,'Standard','Yes',NOW() - INTERVAL 10 DAY,3,NULL,NULL);
INSERT INTO Moderators (user_id, game_id) VALUES
 (2,101),(2,102),(2,103),(2,104),(2,105),(2,106),(2,108),(7,111),(8,111),(2,112),(2,113),(2,114),(2,116),
 (2,121),(2,122),(2,123),(2,124),(2,125),(2,127),(8,128),(7,128),(2,129),(2,130),(2,131);
INSERT INTO Seats (id, game_id) VALUES (12101,121),(12102,121),(12201,122),(12202,122),(12301,123),(12302,123),(12501,125),(12801,128),(13001,130),(10501,105);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (12101,121,3,1),(12102,121,6,1),(12201,122,3,1),(12202,122,6,1),(12301,123,3,1),(12302,123,6,1),(12501,125,3,1),(12801,128,3,1),(13001,130,3,1),(10501,105,3,1);
-- game_stale_reason's edges: exactly 3, 30 and 365 days are not stale yet.
INSERT INTO Games (id, title, status, thread_id, deadline_speed, swf, start_date, max_players, automod_id, full_since) VALUES
 (200,'S date 3 days','Sign-up',2200,'Standard','No',NOW() - INTERVAL 3 DAY,10,NULL,NULL),
 (201,'W full 30 days','Sign-up',2201,'Standard','Yes',NOW() - INTERVAL 40 DAY,1,NULL,NOW() - INTERVAL 30 DAY),
 (202,'W open 365 days','Sign-up',2202,'Standard','Yes',NOW() - INTERVAL 365 DAY,6,NULL,NULL);
INSERT INTO Moderators (user_id, game_id) VALUES (2,200),(2,201),(2,202);
INSERT INTO Seats (id, game_id) VALUES (20101,201);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (20101,201,3,1);

-- ---------------------------------------------------------------------------
-- Logging in: one user per stored password format. test/db/auth.test.ts sets
-- their hashes (made by PHP: test/fixtures/php-auth-reference.json) before
-- every test.
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES
 (900,'LoginY',3),(901,'LoginWrapped',3),(902,'LoginMd5',3),(903,'LoginCost10',3),
 (904,'LoginNone',3),(905,'LoginBlocked',0),(906,'LoginPlaceholder',3);

-- ---------------------------------------------------------------------------
-- The permission matrix: one user per kind of viewer, one game per state.
--   950 admin (1), 951 staff (2), 952 a player from outside, 953 moderator of
--   500-503, 954 player, 955 a player replaced by 956, then 956 by 957,
--   958 member of chat rooms only, 959 a blocked moderator of 501,
--   960 moderator of sub-thread 504 only.
--   Games: 500 Sign-up, 501 In Progress, 502 Finished, 503 Canceled; sub-threads
--   504 (of 501) and 505 (of 502). Players and replacements in 500-503.
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES
 (950,'PermAdmin',1),(951,'PermStaff',2),(952,'PermOutsider',3),(953,'PermMod',3),(954,'PermPlayer',3),
 (955,'PermOriginal',3),(956,'PermSub1',3),(957,'PermSub2',3),(958,'PermMember',3),(959,'PermBlockedMod',0),(960,'PermSubMod',3);
INSERT INTO Games (id, title, status, thread_id, parent_game_id, deadline_speed, swf, start_date, max_players) VALUES
 (500,'Perm signup','Sign-up',1500,NULL,'Standard','No',NOW() + INTERVAL 5 DAY,10),
 (501,'Perm running','In Progress',1501,NULL,'Standard','No',NOW() - INTERVAL 5 DAY,10),
 (502,'Perm finished','Finished',1502,NULL,'Standard','No',NOW() - INTERVAL 50 DAY,10),
 (503,'Perm canceled','Canceled',1503,NULL,'Standard','No',NOW() - INTERVAL 50 DAY,10),
 (504,'Perm sub running','Sub-Thread',1504,501,'Standard','No',NULL,NULL),
 (505,'Perm sub finished','Sub-Thread',1505,502,'Standard','No',NULL,NULL);
INSERT INTO Moderators (user_id, game_id) VALUES (953,500),(953,501),(953,502),(953,503),(959,501),(960,504);
-- In each game, seat n01 is 954's; seat n02 was 955's, then 956's, now 957's.
INSERT INTO Seats (id, game_id) VALUES
 (50001,500),(50002,500),(50101,501),(50102,501),(50201,502),(50202,502),(50301,503),(50302,503);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES
 (50001,500,954,1),(50002,500,955,1),(50002,500,956,2),(50002,500,957,3),
 (50101,501,954,1),(50102,501,955,1),(50102,501,956,2),(50102,501,957,3),
 (50201,502,954,1),(50202,502,955,1),(50202,502,956,2),(50202,502,957,3),
 (50301,503,954,1),(50302,503,955,1),(50302,503,956,2),(50302,503,957,3);
INSERT INTO Chat_rooms (id, game_id, name) VALUES
 (600,501,'Perm room running'),(601,502,'Perm room finished'),(602,504,'Perm room sub'),(603,503,'Perm room canceled'),(604,501,'Perm room empty');
INSERT INTO Chat_users (room_id, user_id) VALUES (600,958),(601,958),(602,958),(603,958);
INSERT INTO Locations (id, game_id, name) VALUES (610,501,'Perm hall');
INSERT INTO Item_templates (id, game_id, name) VALUES (611,501,'Perm key');
INSERT INTO Exits (id, game_id, name, template_id) VALUES (612,501,'Perm door',611);
INSERT INTO Items (id, template_id, game_id, name) VALUES (613,611,501,'Perm key 1');

-- ---------------------------------------------------------------------------
-- game_cancel and game_cancel_stale (test/db/game_cancel.test.ts), with the
-- matrix's users: 950 admin, 951 staff, 952 outsider, 953 moderator of
-- 210-214, 959 a blocked moderator of 211.
--   210 Sign-up, 211 Sign-up, 212 In Progress, 213 Canceled, 214 Sign-up (twice).
--   215-219 for the job: 215 stale, warned 15 days ago; 216 stale, warned 10
--   days ago; 217 stale, never warned; 218 healthy, warned 20 days ago; 219
--   full for 40 days, warned 15 days ago.
-- ---------------------------------------------------------------------------
INSERT INTO Games (id, title, status, thread_id, deadline_speed, swf, start_date, max_players, full_since, stale_notice_at, player_list_id) VALUES
 (210,'Cancel by mod','Sign-up',1210,'Standard','No',NOW() + INTERVAL 5 DAY,10,NULL,NULL,7210),
 (211,'Cancel by admin','Sign-up',1211,'Standard','No',NOW() + INTERVAL 5 DAY,10,NULL,NULL,NULL),
 (212,'Cancel running','In Progress',1212,'Standard','No',NOW() - INTERVAL 5 DAY,10,NULL,NULL,7212),
 (213,'Cancel canceled','Canceled',1213,'Standard','No',NOW() + INTERVAL 5 DAY,10,NULL,NULL,7213),
 (214,'Cancel twice','Sign-up',1214,'Standard','No',NOW() + INTERVAL 5 DAY,10,NULL,NULL,7214),
 (215,'Stale warned 15','Sign-up',1215,'Standard','No',NOW() - INTERVAL 20 DAY,10,NULL,NOW() - INTERVAL 15 DAY,7215),
 (216,'Stale warned 10','Sign-up',1216,'Standard','No',NOW() - INTERVAL 20 DAY,10,NULL,NOW() - INTERVAL 10 DAY,7216),
 (217,'Stale unwarned','Sign-up',1217,'Standard','No',NOW() - INTERVAL 20 DAY,10,NULL,NULL,7217),
 (218,'Healthy warned','Sign-up',1218,'Standard','No',NOW() + INTERVAL 5 DAY,10,NULL,NOW() - INTERVAL 20 DAY,7218),
 (219,'Full stale warned','Sign-up',1219,'Standard','Yes',NOW() - INTERVAL 60 DAY,1,NOW() - INTERVAL 40 DAY,NOW() - INTERVAL 15 DAY,7219);
INSERT INTO Moderators (user_id, game_id) VALUES (953,210),(953,211),(953,212),(953,213),(953,214),(959,211),
 (953,215),(953,216),(953,217),(953,218),(953,219);
INSERT INTO Seats (id, game_id) VALUES (21901,219);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (21901,219,954,1);

-- ---------------------------------------------------------------------------
-- The chat rules (test/db/chat.test.ts). Fixed times in January 2026, so the
-- read windows' edges are exact seconds.
--   306 Cassandra (the site's own account), 970 moderator of 520-522,
--   972 player (own name, avatar), 973 'Raven' (alias, avatar), 974 hidden
--   ("<!-- invis -->"), 975 left room 620 (window closed, place locked),
--   976 window 2026-01-02 00:00:00 to 2026-01-05 12:00:00 (closed, not
--   locked), 977 'Twin' twice over (two members, one alias), 978 a player
--   from outside, 979 moderator of sub-thread 523 only.
--   Games: 520 In Progress, 521 Sign-up, 522 Finished, 523 sub-thread of 520.
--   Rooms: 620 Town (most members, messages 6201-6206), 621 locked room,
--   622 972's place locked (and the moderator's own limit 1, which posts
--   never count down), 623 room limit 2 with 1 left, 624 973's own
--   limit 3, 625 972 only (the moderator isn't a member), 626 in Sign-up,
--   627 in the Finished game, 628 in the sub-thread, 629 a thread (rebuild
--   migration 21).
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (306,'Cassandra Project',3),
 (970,'ChatMod',3),(972,'ChatPlayer',3),(973,'ChatRaven',3),(974,'ChatHidden',3),(975,'ChatGone',3),
 (976,'ChatClosed',3),(977,'ChatTwinA',3),(978,'ChatOutsider',3),(979,'ChatSubMod',3);
INSERT INTO Bio (user_id, avatar) VALUES (306,'306-1000.webp'),(972,'972-1001.webp'),(973,'973-1002.webp'),(974,'974-1003.webp');
INSERT INTO Games (id, title, status, thread_id, parent_game_id, deadline_speed, swf, start_date, max_players) VALUES
 (520,'Chat running','In Progress',1520,NULL,'Standard','No','2026-01-01 00:00:00',10),
 (521,'Chat signup','Sign-up',1521,NULL,'Standard','No',NOW() + INTERVAL 5 DAY,10),
 (522,'Chat finished','Finished',1522,NULL,'Standard','No','2025-12-01 00:00:00',10),
 (523,'Chat sub','Sub-Thread',1523,520,'Standard','No',NULL,NULL);
INSERT INTO Moderators (user_id, game_id) VALUES (970,520),(970,521),(970,522),(979,523);
-- Seats: 52001 972, 52002 973, 52003 974, 52004 975, 52005 976, 52006 977,
-- 52007 971 (below); 52101 972 in 521, 52201 972 in 522.
INSERT INTO Seats (id, game_id) VALUES
 (52001,520),(52002,520),(52003,520),(52004,520),(52005,520),(52006,520),(52101,521),(52201,522);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES
 (52001,520,972,1),(52002,520,973,1),(52003,520,974,1),(52004,520,975,1),(52005,520,976,1),(52006,520,977,1),
 (52101,521,972,1),(52201,522,972,1);
INSERT INTO Chat_rooms (id, game_id, name, `lock`, max_post, remaining_post, created) VALUES
 (620,520,'Town','Off',NULL,NULL,'2026-01-01 00:00:00'),
 (621,520,'Locked room','On',NULL,NULL,'2026-01-01 00:00:00'),
 (622,520,'Place locked','Off',NULL,NULL,'2026-01-01 00:00:00'),
 (623,520,'Room limit','Off',2,1,'2026-01-01 00:00:00'),
 (624,520,'Own limit','Off',NULL,NULL,'2026-01-01 00:00:00'),
 (625,520,'Not the mod','Off',NULL,NULL,'2026-01-01 00:00:00'),
 (626,521,'Before the start','Off',NULL,NULL,'2026-01-01 00:00:00'),
 (627,522,'After the end','Off',NULL,NULL,'2025-12-01 00:00:00'),
 (628,523,'Sub room','Off',NULL,NULL,'2026-01-01 00:00:00');
INSERT INTO Chat_users (room_id, seat_id, user_id, alias, color, `lock`, max_post, remaining_post, open, close) VALUES
 (620,NULL,970,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL),
 (620,52001,NULL,NULL,'#112233','Off',NULL,NULL,'2026-01-01 00:00:00',NULL),
 (620,52002,NULL,'Raven','#445566','Off',NULL,NULL,'2026-01-01 00:00:00',NULL),
 (620,52003,NULL,'<!-- invis -->','#778899','Off',NULL,NULL,'2026-01-01 00:00:00',NULL),
 (620,52004,NULL,NULL,'#000000','On',NULL,NULL,'2026-01-01 00:00:00','2026-01-03 00:00:00'),
 (620,52005,NULL,NULL,'#000000','Off',NULL,NULL,'2026-01-02 00:00:00','2026-01-05 12:00:00'),
 (620,52006,NULL,'Twin','#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL),
 (621,NULL,970,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL),
 (621,52001,NULL,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL),
 (622,NULL,970,NULL,'#000000','Off',1,1,'2026-01-01 00:00:00',NULL),
 (622,52001,NULL,NULL,'#000000','On',NULL,NULL,'2026-01-01 00:00:00',NULL),
 (623,NULL,970,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL),
 (623,52001,NULL,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL),
 (623,52002,NULL,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL),
 (624,52002,NULL,NULL,'#000000','Off',3,3,'2026-01-01 00:00:00',NULL),
 (625,52001,NULL,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL),
 (626,NULL,970,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL),
 (626,52101,NULL,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL),
 (627,52201,NULL,NULL,'#000000','Off',NULL,NULL,'2025-12-02 00:00:00',NULL),
 (628,52001,NULL,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL);
-- A second member under the alias 'Twin' (old games could have two).
INSERT INTO Users (id, name, level) VALUES (971,'ChatTwinB',3);
INSERT INTO Seats (id, game_id) VALUES (52007,520);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (52007,520,971,1);
INSERT INTO Chat_users (room_id, seat_id, alias, color, open) VALUES (620,52007,'Twin','#000000','2026-01-01 00:00:00');
INSERT INTO Chat_messages (id, room_id, user_id, seat_id, message, post_time) VALUES
 (6201,620,972,52001,'first, at the open second','2026-01-01 00:00:00'),
 (6202,620,973,52002,'from Raven, at 976''s open second','2026-01-02 00:00:00'),
 (6203,620,974,52003,'from the hidden member','2026-01-03 00:00:00'),
 (6204,620,306,NULL,'a notice from Cassandra','2026-01-04 00:00:00'),
 (6205,620,970,NULL,'the moderator, at 976''s close second','2026-01-05 12:00:00'),
 (6206,620,972,52001,'after 976''s window closed','2026-01-05 12:00:01'),
 (6271,627,972,52201,'before 972''s window','2025-12-01 12:00:00'),
 (6272,627,972,52201,'inside 972''s window','2025-12-02 12:00:00'),
 (6273,627,970,NULL,'later','2025-12-04 12:00:00');
-- Read pointers (rebuild migration 21): 972 has read to 6203 in Town (3
-- unread); 970 has read everything; 973 and 976 nothing yet.
INSERT INTO Chat_reads (user_id, room_id, last_read_id) VALUES (972,620,6203),(970,620,6206);
-- Room 629, Threads: 6291 starts a thread with replies 6292 and 6293; 6294 is
-- in the main flow. 972 is in the thread and has read the room to 6291 and
-- the thread to 6292.
INSERT INTO Chat_rooms (id, game_id, name, created) VALUES (629,520,'Threads','2026-01-01 00:00:00');
INSERT INTO Chat_users (room_id, seat_id, user_id, open) VALUES
 (629,NULL,970,'2026-01-01 00:00:00'),(629,52001,NULL,'2026-01-01 00:00:00'),
 (629,52002,NULL,'2026-01-01 00:00:00');
INSERT INTO Chat_messages (id, room_id, user_id, seat_id, message, post_time, thread_root_id) VALUES
 (6291,629,972,52001,'a thread starts','2026-01-02 00:00:00',NULL),
 (6292,629,973,52002,'first reply','2026-01-02 01:00:00',6291),
 (6293,629,970,NULL,'second reply','2026-01-02 02:00:00',6291),
 (6294,629,973,52002,'back in the main flow','2026-01-02 03:00:00',NULL);
INSERT INTO Chat_reads (user_id, room_id, last_read_id) VALUES (972,629,6291);
INSERT INTO Chat_thread_reads (user_id, root_id, room_id, last_read_id) VALUES (972,6291,629,6292);
-- A replaced seat (rebuild migration 21): seat 52008 was ChatFirst's (980),
-- now ChatReplacement's (981); each posted one line from it. Room 630
-- 'Replaced' shows real names; room 631 'Masked' shows the seat as 'Wolf 1'.
INSERT INTO Users (id, name, level) VALUES (980,'ChatFirst',3),(981,'ChatReplacement',3);
INSERT INTO Bio (user_id, avatar) VALUES (980,'980-1004.webp');
INSERT INTO Seats (id, game_id) VALUES (52008,520);
INSERT INTO Players (seat_id, game_id, user_id, holder_number, period, number) VALUES
 (52008,520,980,1,NULL,NULL),(52008,520,981,2,'Day',2);
INSERT INTO Chat_rooms (id, game_id, name, created) VALUES
 (630,520,'Replaced','2026-01-01 00:00:00'),(631,520,'Masked','2026-01-01 00:00:00');
INSERT INTO Chat_users (room_id, seat_id, alias, color, open) VALUES
 (630,52008,NULL,'#224466','2026-01-01 00:00:00'),
 (631,52008,'Wolf 1','#664422','2026-01-01 00:00:00');
INSERT INTO Chat_messages (id, room_id, user_id, seat_id, message, post_time) VALUES
 (6301,630,980,52008,'from the first player','2026-01-02 00:00:00'),
 (6302,630,981,52008,'from the replacement','2026-01-03 00:00:00'),
 (6311,631,980,52008,'the wolf, first','2026-01-02 00:00:00'),
 (6312,631,981,52008,'the wolf, later','2026-01-03 00:00:00');
INSERT INTO Chat_reads (user_id, room_id, last_read_id) VALUES (980,630,6301);
-- Two seats in one game (Todd, 2026-12-24: a dead player may replace into a
-- second seat): ChatTwoSeats (982) died in seat 52009, then replaced ChatSeatTwo
-- (983) in seat 52010. Room 632 has a place for each seat; the living one wins.
INSERT INTO Users (id, name, level) VALUES (982,'ChatTwoSeats',3),(983,'ChatSeatTwo',3);
INSERT INTO Seats (id, game_id, death_phase, death_day) VALUES (52009,520,'Night',1),(52010,520,NULL,NULL);
INSERT INTO Players (seat_id, game_id, user_id, holder_number, period, number) VALUES
 (52009,520,982,1,NULL,NULL),(52010,520,983,1,NULL,NULL),(52010,520,982,2,'Day',2);
INSERT INTO Chat_rooms (id, game_id, name, created) VALUES (632,520,'Two seats','2026-01-01 00:00:00');
INSERT INTO Chat_users (room_id, seat_id, alias, color, open) VALUES
 (632,52009,'Dead seat','#000000','2026-01-01 00:00:00'),
 (632,52010,'Live seat','#000000','2026-01-01 00:00:00');

-- ---------------------------------------------------------------------------
-- Game orders (step 4.5d; server/test/db/orders.test.ts).
--   Game 524 'Orders running', In Progress, day 2 by day; moderator 984.
--   Seats: 52401 OrderWolfA (985: Kill, Watch; the living; a note; group
--   Wolves), 52402 OrderWolfB (986: Kill; the living; group wolves, any case),
--   52403 OrderSeer (987: Peek; anyone), 52404 OrderDead (988: dead,
--   Night 1; Haunt), 52405 OrderMedium (989: Raise; the dead), 52406 first
--   OrderFirst (990), now OrderSecond (991: Protect; the living), 52407
--   OrderTwice (992) dead, Night 1, and 52408 first OrderGoneB (993), now
--   OrderTwice (992: Guard; the living).
--   Rooms: 640 'Mod chat - OrderWolfA' (985, the moderator), 641 'Wolves'
--   (985, 986), 642 'Locked' (room locked; 985), 643 'Closed' (985's window
--   closed), 644 'Town' (985 locked, 987), 645 'Seat rooms' (52406, 52408).
-- ---------------------------------------------------------------------------
INSERT INTO Roles (id, type) VALUES (2,'Wolf');
INSERT INTO Users (id, name, level) VALUES (984,'OrderMod',3),(985,'OrderWolfA',3),(986,'OrderWolfB',3),
 (987,'OrderSeer',3),(988,'OrderDead',3),(989,'OrderMedium',3),(990,'OrderFirst',3),(991,'OrderSecond',3),
 (992,'OrderTwice',3),(993,'OrderGoneB',3);
INSERT INTO Games (id, title, status, thread_id, parent_game_id, deadline_speed, swf, start_date, max_players, day, phase) VALUES
 (524,'Orders running','In Progress',1524,NULL,'Standard','No','2026-01-01 00:00:00',10,2,'day');
INSERT INTO Moderators (user_id, game_id) VALUES (984,524);
INSERT INTO Seats (id, game_id, role_id, game_action, ga_desc, ga_text, ga_group, death_phase, death_day) VALUES
 (52401,524,2,'alive','Kill, Watch ,','on','Wolves',NULL,NULL),
 (52402,524,2,'alive','Kill','','wolves',NULL,NULL),
 (52403,524,1,'all','Peek','',NULL,NULL,NULL),
 (52404,524,1,'dead','Haunt','',NULL,'Night',1),
 (52405,524,1,'dead','Raise','',NULL,NULL,NULL),
 (52406,524,1,'alive','Protect','',NULL,NULL,NULL),
 (52407,524,1,'none','Wander','',NULL,'Night',1),
 (52408,524,1,'alive','Guard','',NULL,NULL,NULL);
INSERT INTO Players (seat_id, game_id, user_id, holder_number, period, number) VALUES
 (52401,524,985,1,NULL,NULL),(52402,524,986,1,NULL,NULL),(52403,524,987,1,NULL,NULL),(52404,524,988,1,NULL,NULL),
 (52405,524,989,1,NULL,NULL),(52406,524,990,1,NULL,NULL),(52406,524,991,2,'Day',2),(52407,524,992,1,NULL,NULL),
 (52408,524,993,1,NULL,NULL),(52408,524,992,2,'Day',2);
INSERT INTO Chat_rooms (id, game_id, name, `lock`, created) VALUES
 (640,524,'Mod chat - OrderWolfA','Off','2026-01-01 00:00:00'),(641,524,'Wolves','Off','2026-01-01 00:00:00'),
 (642,524,'Locked','On','2026-01-01 00:00:00'),(643,524,'Closed','Off','2026-01-01 00:00:00'),
 (644,524,'Town','Off','2026-01-01 00:00:00'),(645,524,'Seat rooms','Off','2026-01-01 00:00:00');
INSERT INTO Chat_users (room_id, seat_id, user_id, alias, `lock`, open, close) VALUES
 (640,52401,NULL,NULL,'Off','2026-01-01 00:00:00',NULL),
 (640,NULL,984,NULL,'Off','2026-01-01 00:00:00',NULL),
 (641,52401,NULL,'Wolf A','Off','2026-01-01 00:00:00',NULL),
 (641,52402,NULL,'Wolf B','Off','2026-01-01 00:00:00',NULL),
 (642,52401,NULL,NULL,'Off','2026-01-01 00:00:00',NULL),
 (643,52401,NULL,NULL,'Off','2026-01-01 00:00:00','2026-01-02 00:00:00'),
 (644,52401,NULL,NULL,'On','2026-01-01 00:00:00',NULL),
 (644,52403,NULL,NULL,'Off','2026-01-01 00:00:00',NULL),
 (645,52406,NULL,NULL,'Off','2026-01-01 00:00:00',NULL),
 (645,52408,NULL,NULL,'Off','2026-01-01 00:00:00',NULL);
-- Orders: OrderFirst's Protect today (its seat now OrderSecond's); a wolf
-- kill yesterday and one today (OrderWolfB's); an old-style cancel yesterday.
INSERT INTO Game_orders (id, user_id, seat_id, game_id, `desc`, target_id, target_daykill, user_text, cancel, day, last_updated) VALUES
 (70001,990,52406,524,'Protect',985,0,'',NULL,2,'2026-01-03 10:00:00'),
 (70002,985,52401,524,'Kill',987,0,'first night',NULL,1,'2026-01-02 10:00:00'),
 (70003,986,52402,524,'Kill',989,0,'',NULL,2,'2026-01-03 11:00:00'),
 (70004,987,52403,524,'Peek',985,0,'which one',1,1,'2026-01-02 11:00:00');

-- Avatars (step 4.5e; test/db/avatars.test.ts): who the daily job checks.
-- 994 logged in lately, 995 only long ago, 996 lately but blocked, 1146
-- lately but their BGG account was found deleted; Cassandra (306) is never
-- checked. Players of game 524 (In Progress) count too.
INSERT INTO Users (id, name, level) VALUES (994,'AvatarRecent',3),(995,'AvatarIdle',3),(996,'AvatarBlocked',0);
INSERT INTO Users (id, name, level, bgg_deleted_at) VALUES (1146,'AvatarGone',3,'2026-12-20 10:00:00');
INSERT INTO Bio (user_id, avatar) VALUES (994,'994-5001.webp');
INSERT INTO Remember_tokens (user_id, selector, validator_hash, persistent, expires, created) VALUES
 (994, UNHEX('a400000000000001'), UNHEX(REPEAT('11',32)), 1, NOW() + INTERVAL 30 DAY, NOW() - INTERVAL 2 DAY),
 (995, UNHEX('a400000000000002'), UNHEX(REPEAT('22',32)), 1, NOW() - INTERVAL 10 DAY, NOW() - INTERVAL 100 DAY),
 (996, UNHEX('a400000000000003'), UNHEX(REPEAT('33',32)), 1, NOW() + INTERVAL 30 DAY, NOW() - INTERVAL 1 DAY),
 (306, UNHEX('a400000000000004'), UNHEX(REPEAT('44',32)), 1, NOW() + INTERVAL 30 DAY, NOW() - INTERVAL 1 DAY),
 (1146, UNHEX('a400000000000005'), UNHEX(REPEAT('55',32)), 1, NOW() + INTERVAL 30 DAY, NOW() - INTERVAL 1 DAY);

-- ---------------------------------------------------------------------------
-- The live layer (step 4.7; test/db/live.test.ts, live-stream.test.ts).
--   Game 525 'Live running', In Progress, day 2 by day; moderator 997.
--   Seats: 52501 LiveWolf (998: Kill; group Pack), 52502 LiveWolfB (1002:
--   Kill; group pack, any case), 52503 LiveVillager (999: Peek, anyone),
--   52504 LiveHidden (1000). 1001 LiveOutsider is in nothing.
--   Rooms: 650 'Live wolves' (52501 'Wolf 1', 52502 'Wolf 2'), 651 'Live
--   town' (52501, 52502, 52503, 52504 hidden, and the moderator), 652 'Live
--   closed' (52501, its window closed a day ago).
--   Messages: 65101 by LiveWolf in the town, 65102 a reply in its thread by
--   LiveVillager, 65201 in the closed room after its window closed.
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (997,'LiveMod',3),(998,'LiveWolf',3),(999,'LiveVillager',3),
 (1000,'LiveHidden',3),(1001,'LiveOutsider',3),(1002,'LiveWolfB',3);
INSERT INTO Games (id, title, status, thread_id, parent_game_id, deadline_speed, swf, start_date, max_players, day, phase) VALUES
 (525,'Live running','In Progress',1525,NULL,'Standard','No','2026-01-01 00:00:00',10,2,'day');
INSERT INTO Moderators (user_id, game_id) VALUES (997,525);
INSERT INTO Seats (id, game_id, role_id, game_action, ga_desc, ga_text, ga_group, death_phase, death_day) VALUES
 (52501,525,2,'alive','Kill','','Pack',NULL,NULL),
 (52502,525,2,'alive','Kill','','pack',NULL,NULL),
 (52503,525,1,'all','Peek','',NULL,NULL,NULL),
 (52504,525,1,'none','','',NULL,NULL,NULL);
INSERT INTO Players (seat_id, game_id, user_id, holder_number, period, number) VALUES
 (52501,525,998,1,NULL,NULL),(52502,525,1002,1,NULL,NULL),(52503,525,999,1,NULL,NULL),(52504,525,1000,1,NULL,NULL);
INSERT INTO Chat_rooms (id, game_id, name, `lock`, created) VALUES
 (650,525,'Live wolves','Off','2026-01-01 00:00:00'),(651,525,'Live town','Off','2026-01-01 00:00:00'),
 (652,525,'Live closed','Off','2026-01-01 00:00:00');
INSERT INTO Chat_users (room_id, seat_id, user_id, alias, color, open, close) VALUES
 (650,52501,NULL,'Wolf 1','#aa0000','2026-01-01 00:00:00',NULL),
 (650,52502,NULL,'Wolf 2','#00aa00','2026-01-01 00:00:00',NULL),
 (651,52501,NULL,NULL,'#000000','2026-01-01 00:00:00',NULL),
 (651,52502,NULL,NULL,'#000000','2026-01-01 00:00:00',NULL),
 (651,52503,NULL,NULL,'#0000aa','2026-01-01 00:00:00',NULL),
 (651,52504,NULL,'<!-- invis -->','#000000','2026-01-01 00:00:00',NULL),
 (651,NULL,997,NULL,'#000000','2026-01-01 00:00:00',NULL),
 (652,52501,NULL,NULL,'#000000','2026-01-01 00:00:00',NOW() - INTERVAL 1 DAY);
INSERT INTO Chat_messages (id, room_id, user_id, seat_id, message, post_time, thread_root_id) VALUES
 (65101,651,998,52501,'hello town',NOW() - INTERVAL 2 HOUR,NULL),
 (65102,651,999,52503,'a reply',NOW() - INTERVAL 1 HOUR,65101),
 (65201,652,997,NULL,'after it closed',NOW() - INTERVAL 1 HOUR,NULL);

-- ---------------------------------------------------------------------------
-- The chat and order endpoints (step 5.1; test/db/api-chat-orders.test.ts).
-- The tests log in for real, with the login tests' password.
--   Game 530 'Api running', In Progress, day 2 by day; moderator 1010.
--   Sub-thread 531 (no phase log of its own: it uses 530's).
--   Users: 1010 ApiMod, 1011 ApiPlayer (seat 53001: Kill, the living, a note),
--   1012 ApiFirst (seat 53002's first player, replaced), 1013 ApiSecond (seat
--   53002 now: Peek, anyone), 1014 ApiHidden (seat 53003, hidden in the
--   town), 1015 ApiOutsider, 1016 ApiStaff (level 2), 1017 ApiAdmin (level 1),
--   1018 ApiBlocked (the test blocks it after logging in).
--   Rooms: 660 'Api town' (53001, 53002, 53003 hidden, the moderator), 661
--   'Api secret' (53001, the moderator), 662 'Api sub' in 531 (53001).
--   Messages: 66001 by ApiPlayer and 66002 by ApiFirst in the town, 66101 in
--   the secret room, 66201 in the sub-thread.
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (1010,'ApiMod',3),(1011,'ApiPlayer',3),(1012,'ApiFirst',3),
 (1013,'ApiSecond',3),(1014,'ApiHidden',3),(1015,'ApiOutsider',3),(1016,'ApiStaff',2),(1017,'ApiAdmin',1),
 (1018,'ApiBlocked',3);
INSERT INTO Games (id, title, status, thread_id, parent_game_id, deadline_speed, swf, start_date, max_players, day, phase) VALUES
 (530,'Api running','In Progress',1530,NULL,'Standard','No','2026-01-01 00:00:00',10,2,'day'),
 (531,'Api sub','Sub-Thread',1531,530,'Standard','No','2026-01-01 00:00:00',10,0,'night');
INSERT INTO Moderators (user_id, game_id) VALUES (1010,530),(1010,531);
INSERT INTO Seats (id, game_id, role_id, game_action, ga_desc, ga_text, ga_group, death_phase, death_day) VALUES
 (53001,530,2,'alive','Kill','on',NULL,NULL,NULL),
 (53002,530,1,'all','Peek','',NULL,NULL,NULL),
 (53003,530,1,'none','','',NULL,NULL,NULL);
INSERT INTO Players (seat_id, game_id, user_id, holder_number, period, number) VALUES
 (53001,530,1011,1,NULL,NULL),(53002,530,1012,1,NULL,NULL),(53002,530,1013,2,'Day',2),(53003,530,1014,1,NULL,NULL);
INSERT INTO Game_day_log (game_id, phase, `day`, change_time) VALUES
 (530,'night',0,'2026-01-01 00:00:00'),(530,'day',1,'2026-01-02 00:00:00'),
 (530,'night',1,'2026-01-02 12:00:00'),(530,'day',2,'2026-01-03 00:00:00');
INSERT INTO Chat_rooms (id, game_id, name, `lock`, created) VALUES
 (660,530,'Api town','Off','2026-01-01 00:00:00'),(661,530,'Api secret','Off','2026-01-01 00:00:00'),
 (662,531,'Api sub','Off','2026-01-01 00:00:00');
INSERT INTO Chat_users (room_id, seat_id, user_id, alias, color, open, close) VALUES
 (660,53001,NULL,NULL,'#aa0000','2026-01-01 00:00:00',NULL),
 (660,53002,NULL,NULL,'#00aa00','2026-01-01 00:00:00',NULL),
 (660,53003,NULL,'<!-- invis -->','#000000','2026-01-01 00:00:00',NULL),
 (660,NULL,1010,NULL,'#0000aa','2026-01-01 00:00:00',NULL),
 (661,53001,NULL,NULL,'#aa0000','2026-01-01 00:00:00',NULL),
 (661,NULL,1010,NULL,'#0000aa','2026-01-01 00:00:00',NULL),
 (662,53001,NULL,NULL,'#aa0000','2026-01-01 00:00:00',NULL);
INSERT INTO Chat_messages (id, room_id, user_id, seat_id, message, post_time) VALUES
 (66001,660,1011,53001,'town hello',NOW() - INTERVAL 1 HOUR),
 (66002,660,1012,53002,'before I left',NOW() - INTERVAL 2 HOUR),
 (66101,661,1011,53001,'a secret',NOW() - INTERVAL 1 HOUR),
 (66201,662,1011,53001,'sub hello',NOW() - INTERVAL 1 HOUR);

-- ---------------------------------------------------------------------------
-- Chat room setup (step 5.5c; test/db/api-chat-setup.test.ts). Before the
-- 5.5b block, so the jobs branch's section at the end merges cleanly.
--   Users: 1107 CsMod (moderates every game here; profile color #aa0000),
--   1108 CsCoMod (co-moderates 620), 1109 CsA (profile color #112233), 1110
--   CsB, 1111 CsC, 1112 CsD, 1113 CsOut (in nothing), 1114 CsStaff (level 2),
--   1115 CsAdmin (level 1), 1116 CsBlocked (level 0), 1117 CsRep (held 62004
--   before CsD).
--   Games: 620 In Progress, day 2: CsA 62001 (alias Fox), CsB 62002, CsC 62003
--   (dead), CsD 62004 (the second holder). Its rooms: 711 Wolves (CsA, CsB,
--   both moderators; posts used up and locked On; a line with a thread
--   reply, reaction, mention, edit and read pointers; location 720 points
--   at it), 712 CsA's mod chat (Seats.modchat_id), 713 Secure (CsC, hidden
--   CsB, CsMod). 621 Sign-up with CsA, CsB (mod and pair chats). 622
--   Finished with room 714; 623 Canceled; 625 a sub-thread of
--   620; 626 a sub-thread of 622. 627 In Progress with room 715 (another
--   game's room). 628 In Progress with CsA, CsB, CsC and room 716 holding
--   exactly CsA's and CsB's seats (a pair that exists).
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (1107,'CsMod',3),(1108,'CsCoMod',3),(1109,'CsA',3),(1110,'CsB',3),(1111,'CsC',3),
 (1112,'CsD',3),(1113,'CsOut',3),(1114,'CsStaff',2),(1115,'CsAdmin',1),(1116,'CsBlocked',0),(1117,'CsRep',3);
INSERT INTO Bio (user_id, chat_color) VALUES (1107,'#aa0000'),(1109,'#112233');
INSERT INTO Games (id, number, title, status, winner, thread_id, parent_game_id, deadline_speed, start_date, end_date, max_players, phase, day) VALUES
 (620,9620,'Cs running','In Progress','',16200,NULL,'Standard','2026-12-01 18:00:00',NULL,NULL,'day',2),
 (621,NULL,'Cs signup','Sign-up','',16201,NULL,'Standard','2027-03-01 18:00:00',NULL,NULL,'night',0),
 (622,9622,'Cs finished','Finished','Good',16202,NULL,'Standard','2026-01-01 18:00:00','2026-02-01 18:00:00',NULL,'day',4),
 (623,NULL,'Cs canceled','Canceled','',16203,NULL,'Standard','2027-03-01 18:00:00',NULL,NULL,'night',0),
 (625,NULL,'Cs running sub','Sub-Thread','',16205,620,'Standard',NULL,NULL,NULL,'night',0),
 (626,NULL,'Cs finished sub','Sub-Thread','',16206,622,'Standard',NULL,NULL,NULL,'night',0),
 (627,9627,'Cs other','In Progress','',16207,NULL,'Standard','2026-12-01 18:00:00',NULL,NULL,'day',1),
 (628,9628,'Cs pairs','In Progress','',16208,NULL,'Standard','2026-12-01 18:00:00',NULL,NULL,'day',1);
INSERT INTO Moderators (user_id, game_id) VALUES (1107,620),(1108,620),(1107,621),(1107,622),(1107,623),(1107,625),
 (1108,625),(1107,626),(1107,627),(1107,628);
INSERT INTO Chat_rooms (id, game_id, name, `lock`, max_post, remaining_post, created) VALUES
 (711,620,'Wolves','On',10,0,'2026-12-01 18:00:00'),(712,620,'Mod chat - CsA','Off',NULL,NULL,'2026-12-01 18:00:00'),
 (713,620,'Secure','Secure',NULL,NULL,'2026-12-01 18:00:00'),(714,622,'Cs old room','Off',NULL,NULL,'2026-01-01 18:00:00'),
 (715,627,'Cs other room','Off',NULL,NULL,'2026-12-01 18:00:00'),(716,628,'Player chat - CsA, CsB','Off',NULL,NULL,'2026-12-01 18:00:00');
INSERT INTO Seats (id, game_id, role_id, player_alias, alias_color, death_phase, death_day, modchat_id) VALUES
 (62001,620,1,'Fox','#112233',NULL,NULL,712),(62002,620,1,NULL,'#000000',NULL,NULL,NULL),
 (62003,620,1,NULL,'#000000','Night',1,NULL),(62004,620,1,NULL,'#000000',NULL,NULL,NULL),
 (62101,621,1,NULL,'#000000',NULL,NULL,NULL),(62102,621,1,NULL,'#000000',NULL,NULL,NULL),
 (62201,622,1,NULL,'#000000',NULL,NULL,NULL),
 (62801,628,1,NULL,'#000000',NULL,NULL,NULL),(62802,628,1,NULL,'#000000',NULL,NULL,NULL),(62803,628,1,NULL,'#000000',NULL,NULL,NULL);
INSERT INTO Players (seat_id, game_id, user_id, holder_number, started_at) VALUES
 (62001,620,1109,1,NOW() - INTERVAL 10 DAY),(62002,620,1110,1,NOW() - INTERVAL 10 DAY),(62003,620,1111,1,NOW() - INTERVAL 10 DAY),
 (62004,620,1117,1,NOW() - INTERVAL 10 DAY),(62004,620,1112,2,NOW() - INTERVAL 2 DAY),
 (62101,621,1109,1,NOW() - INTERVAL 10 DAY),(62102,621,1110,1,NOW() - INTERVAL 10 DAY),
 (62201,622,1109,1,NOW() - INTERVAL 400 DAY),
 (62801,628,1109,1,NOW() - INTERVAL 10 DAY),(62802,628,1110,1,NOW() - INTERVAL 10 DAY),(62803,628,1111,1,NOW() - INTERVAL 10 DAY);
INSERT INTO Chat_users (id, room_id, seat_id, user_id, alias, color, `lock`, max_post, remaining_post, open, close) VALUES
 (71101,711,62001,NULL,'Fox','#112233','On',5,0,'2026-12-01 18:00:00',NULL),
 (71102,711,62002,NULL,NULL,'#000000','Off',NULL,NULL,'2026-12-01 18:00:00',NULL),
 (71103,711,NULL,1107,NULL,'#aa0000','Off',NULL,NULL,'2026-12-01 18:00:00',NULL),
 (71104,711,NULL,1108,NULL,'#000000','Off',NULL,NULL,'2026-12-01 18:00:00',NULL),
 (71201,712,62001,NULL,NULL,'#112233','Off',NULL,NULL,'2026-12-01 18:00:00',NULL),
 (71202,712,NULL,1107,NULL,'#aa0000','Off',NULL,NULL,'2026-12-01 18:00:00',NULL),
 (71203,712,NULL,1108,NULL,'#000000','Off',NULL,NULL,'2026-12-01 18:00:00',NULL),
 (71301,713,62003,NULL,NULL,'#000000','Off',NULL,NULL,'2026-12-01 18:00:00',NULL),
 (71302,713,62002,NULL,'<!-- invis -->','#000000','Off',NULL,NULL,'2026-12-01 18:00:00',NULL),
 (71303,713,NULL,1107,NULL,'#aa0000','Off',NULL,NULL,'2026-12-01 18:00:00',NULL),
 (71401,714,62201,NULL,NULL,'#000000','Off',NULL,NULL,'2026-01-01 18:00:00',NULL),
 (71501,715,NULL,1107,NULL,'#000000','Off',NULL,NULL,'2026-12-01 18:00:00',NULL),
 (71601,716,62801,NULL,NULL,'#000000','Off',NULL,NULL,'2026-12-01 18:00:00',NULL),
 (71602,716,62802,NULL,NULL,'#000000','Off',NULL,NULL,'2026-12-01 18:00:00',NULL),
 (71603,716,NULL,1107,NULL,'#000000','Off',NULL,NULL,'2026-12-01 18:00:00',NULL);
INSERT INTO Chat_messages (id, room_id, user_id, seat_id, message, thread_root_id, reply_to_id) VALUES
 (71101,711,1109,62001,'first',NULL,NULL),(71102,711,1110,62002,'in a thread',71101,NULL),(71103,711,1107,NULL,'quoting',NULL,71101);
INSERT INTO Chat_message_edits (message_id, message) VALUES (71101,'frist');
INSERT INTO Chat_reactions (message_id, user_id, seat_id, emoji) VALUES (71101,1110,62002,'👍');
INSERT INTO Chat_mentions (message_id, seat_id) VALUES (71103,62001);
INSERT INTO Chat_reads (user_id, room_id, last_read_id) VALUES (1109,711,71103);
INSERT INTO Chat_thread_reads (user_id, root_id, room_id, last_read_id) VALUES (1109,71101,711,71102);
INSERT INTO Locations (id, game_id, name, room_id) VALUES (720,620,'Cs hall',711);

-- ---------------------------------------------------------------------------
-- Moderator tools, part two (step 5.5b; test/db/api-seats.test.ts). Before
-- the 5.5a block, so the jobs branch's section at the end merges cleanly.
--   Users: 1097 SsMod (moderates every game here), 1098 SsA, 1099 SsB, 1100
--   SsC, 1101 SsOut (in nothing), 1102 SsStaff (level 2), 1103 SsBlocked
--   (level 0), 1104 SsDead (a dead seat in 618), 1105 SsRep, 1106 SsAdmin
--   (level 1).
--   Games: 612 Sign-up, max 2, SsA's seat 61201 waits for confirmation; 613
--   In Progress; 614 Sign-up with room 710: SsB's seat 61401 has a place
--   there, SsC's seat 61402 a place and a line; 615 Sign-up (moderator adds
--   and removes); 616 In Progress: SsA 61601 (alias Fox), SsB 61602 (alias
--   Owl), SsC 61603; 617 Sign-up with three seats (roles); 618 In Progress,
--   day 2, day: SsA 61801, SsB 61802, SsDead 61803 (dead night 1), SsC 61804,
--   with votes and the tally; 619 Finished with SsA's seat 61901.
--   Votes in 618 (posts 61801-61805): day 1 SsDead on SsB (before dying);
--   day 2 SsA on SsB, SsB on SsA, SsC on SsA.
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (1097,'SsMod',3),(1098,'SsA',3),(1099,'SsB',3),(1100,'SsC',3),(1101,'SsOut',3),
 (1102,'SsStaff',2),(1103,'SsBlocked',0),(1104,'SsDead',3),(1105,'SsRep',3),(1106,'SsAdmin',1);
INSERT INTO Games (id, number, title, status, winner, thread_id, deadline_speed, start_date, end_date, max_players, phase, day) VALUES
 (612,NULL,'Ss signup','Sign-up','',1612,'Standard','2027-03-01 18:00:00',NULL,2,'night',0),
 (613,9613,'Ss running','In Progress','',1613,'Standard','2026-12-01 18:00:00',NULL,NULL,'day',1),
 (614,NULL,'Ss leave','Sign-up','',1614,'Standard','2027-03-01 18:00:00',NULL,NULL,'night',0),
 (615,NULL,'Ss add','Sign-up','',1615,'Standard','2027-03-01 18:00:00',NULL,5,'night',0),
 (616,9616,'Ss edit','In Progress','',1616,'Standard','2026-12-01 18:00:00',NULL,NULL,'day',3),
 (617,NULL,'Ss roles','Sign-up','',1617,'Standard','2027-03-01 18:00:00',NULL,NULL,'night',0),
 (618,9618,'Ss replace','In Progress','',1618,'Standard','2026-12-01 18:00:00',NULL,NULL,'day',2),
 (619,9619,'Ss finished','Finished','Good',1619,'Standard','2026-01-01 18:00:00','2026-02-01 18:00:00',NULL,'day',4);
INSERT INTO Moderators (user_id, game_id) VALUES (1097,612),(1097,613),(1097,614),(1097,615),(1097,616),(1097,617),(1097,618),(1097,619);
INSERT INTO Seats (id, game_id, role_id, role_name, side, player_alias, alias_color, death_phase, death_day, need_to_confirm, mod_comment) VALUES
 (61201,612,1,NULL,NULL,NULL,'#000000',NULL,NULL,1,NULL),
 (61301,613,1,NULL,NULL,NULL,'#000000',NULL,NULL,NULL,NULL),
 (61401,614,1,NULL,NULL,NULL,'#000000',NULL,NULL,NULL,NULL),(61402,614,1,NULL,NULL,NULL,'#000000',NULL,NULL,NULL,NULL),
 (61601,616,1,'Seer','Good','Fox','#112233',NULL,NULL,NULL,'note'),(61602,616,1,NULL,NULL,'Owl','#000000',NULL,NULL,NULL,NULL),
 (61603,616,1,NULL,NULL,NULL,'#000000',NULL,NULL,NULL,NULL),
 (61701,617,1,NULL,NULL,NULL,'#000000',NULL,NULL,NULL,NULL),(61702,617,1,NULL,NULL,NULL,'#000000',NULL,NULL,NULL,NULL),
 (61703,617,1,NULL,NULL,NULL,'#000000',NULL,NULL,NULL,'first'),
 (61801,618,1,NULL,NULL,NULL,'#000000',NULL,NULL,NULL,NULL),(61802,618,1,NULL,NULL,NULL,'#000000',NULL,NULL,NULL,NULL),
 (61803,618,1,NULL,NULL,NULL,'#000000','Night',1,NULL,NULL),(61804,618,1,NULL,NULL,NULL,'#000000',NULL,NULL,NULL,NULL),
 (61901,619,1,'Villager','Good',NULL,'#000000',NULL,NULL,NULL,NULL);
INSERT INTO Players (seat_id, game_id, user_id, holder_number, started_at) VALUES
 (61201,612,1098,1,NOW() - INTERVAL 10 DAY),(61301,613,1098,1,NOW() - INTERVAL 10 DAY),
 (61401,614,1099,1,NOW() - INTERVAL 10 DAY),(61402,614,1100,1,NOW() - INTERVAL 10 DAY),
 (61601,616,1098,1,NOW() - INTERVAL 10 DAY),(61602,616,1099,1,NOW() - INTERVAL 10 DAY),(61603,616,1100,1,NOW() - INTERVAL 10 DAY),
 (61701,617,1098,1,NOW() - INTERVAL 10 DAY),(61702,617,1099,1,NOW() - INTERVAL 10 DAY),(61703,617,1100,1,NOW() - INTERVAL 10 DAY),
 (61801,618,1098,1,NOW() - INTERVAL 10 DAY),(61802,618,1099,1,NOW() - INTERVAL 10 DAY),
 (61803,618,1104,1,NOW() - INTERVAL 10 DAY),(61804,618,1100,1,NOW() - INTERVAL 10 DAY),
 (61901,619,1098,1,NOW() - INTERVAL 400 DAY);
INSERT INTO Chat_rooms (id, game_id, name) VALUES (710,614,'Ss early room');
INSERT INTO Chat_users (room_id, seat_id) VALUES (710,61401),(710,61402);
INSERT INTO Chat_messages (id, room_id, user_id, seat_id, message, post_time) VALUES (71001,710,1100,61402,'early hello',NOW() - INTERVAL 1 DAY);
INSERT INTO Posts (article_id, game_id, user_id, time_stamp, text) VALUES
 (61801,618,1104,NOW() - INTERVAL 3 DAY,'vote SsB'),(61802,618,1098,NOW() - INTERVAL 1 DAY,'vote SsB'),
 (61803,618,1099,NOW() - INTERVAL 1 DAY,'vote SsA'),(61804,618,1100,NOW() - INTERVAL 1 DAY,'vote SsA');
INSERT INTO Votes (id, game_id, article_id, day, voter, votee, type, edited) VALUES
 (61801,618,61801,1,1104,1099,'vote',0),(61802,618,61802,2,1098,1099,'vote',0),
 (61803,618,61803,2,1099,1098,'vote',0),(61804,618,61804,2,1100,1098,'vote',0);
INSERT INTO Tally (id, game_id, day, voter, votee, vote_article, vote_count) VALUES
 (61801,618,1,1104,1099,61801,1),(61802,618,2,1098,1099,61802,1),(61803,618,2,1099,1098,61803,2),(61804,618,2,1100,1098,61804,3);

-- ---------------------------------------------------------------------------
-- Moderator tools, part one (step 5.5a; test/db/api-moderation.test.ts).
-- Before the 5.4b block, so the jobs branch's section at the end merges
-- cleanly. Each test changes its own game.
--   Users: 1090 MdMod (moderates every game here), 1091 MdCoMod (co-moderates
--   600 and 601), 1092 MdPlayer (a seat in 601 and 602), 1093 MdOut (in
--   nothing), 1094 MdStaff (level 2), 1095 MdAdmin (level 1), 1096 MdBlocked.
--   Games: 600 Sign-up (edit view); 601 Sign-up, max 3 (details,
--   moderators, edit view); 602 In Progress, night 1, dawn chat reset on,
--   with sub-thread 603 and room 700 (posts used up, locked), room 701
--   (Secure); 604 Finished; 605 Canceled; 606 Sign-up (cancel); 607 Sign-up
--   with a waiting BGG action (delete); 608 In Progress (close); 609 In
--   Progress with queued physics (finish and reopen); 611 Sign-up (start).
--   Vote tally recount (step 7.4): 2950 In Progress with the vote counter on
--   (moderated by MdMod and MdCoMod; MdPlayer holds seat 295001), 2951 In
--   Progress with it off (MdMod).
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (1090,'MdMod',3),(1091,'MdCoMod',3),(1092,'MdPlayer',3),(1093,'MdOut',3),
 (1094,'MdStaff',2),(1095,'MdAdmin',1),(1096,'MdBlocked',0);
INSERT INTO Games (id, number, title, status, winner, thread_id, parent_game_id, deadline_speed, swf, start_date, end_date, complex,
                   max_players, phase, day, dawn_chat_reset) VALUES
 (600,NULL,'Md waiting','Sign-up','',1600,NULL,'Standard','No','2027-03-01 18:00:00',NULL,'Medium',NULL,'night',0,'No'),
 (601,NULL,'Md signup','Sign-up','',1601,NULL,'Standard','No','2027-03-01 18:00:00',NULL,'Medium',3,'night',0,'No'),
 (602,9602,'Md running','In Progress','',1602,NULL,'Standard','No','2026-12-01 18:00:00',NULL,'Low',NULL,'night',1,'Yes'),
 (603,NULL,'Sub-Thread','Sub-Thread','',1603,602,'Standard','No',NULL,NULL,'Low',NULL,'night',0,'No'),
 (604,9604,'Md finished','Finished','Evil',1604,NULL,'Standard','No','2026-01-01 18:00:00','2026-02-01 18:00:00','Low',NULL,'day',5,'No'),
 (605,NULL,'Md canceled','Canceled','',1605,NULL,'Standard','No','2027-03-01 18:00:00',NULL,'Medium',NULL,'night',0,'No'),
 (606,NULL,'Md to cancel','Sign-up','',1606,NULL,'Standard','No','2027-03-01 18:00:00',NULL,'Medium',NULL,'night',0,'No'),
 (607,NULL,'Md to delete','Sign-up','',1607,NULL,'Standard','No','2027-03-01 18:00:00',NULL,'Medium',NULL,'night',0,'No'),
 (608,9608,'Md abandoned','In Progress','',1608,NULL,'Standard','No','2026-11-01 18:00:00',NULL,'Low',NULL,'day',4,'No'),
 (609,9609,'Md to finish','In Progress','',1609,NULL,'Standard','No','2026-11-01 18:00:00',NULL,'Low',NULL,'day',6,'No'),
 (611,NULL,'Md to start','Sign-up','',1611,NULL,'Standard','No','2027-03-01 18:00:00',NULL,'Medium',NULL,'night',0,'No');
INSERT INTO Moderators (user_id, game_id, comment) VALUES
 (1090,600,NULL),(1091,600,NULL),(1090,601,'kept'),(1091,601,NULL),(1090,602,NULL),(1090,603,NULL),(1090,604,NULL),
 (1090,605,NULL),(1090,606,NULL),(1090,607,NULL),(1090,608,NULL),(1090,609,NULL),
 (1090,611,NULL);
INSERT INTO Seats (id, game_id, role_id, role_name, side) VALUES (60101,601,1,NULL,NULL),(60201,602,1,'Villager','Good');
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (60101,601,1092,1),(60201,602,1092,1);
INSERT INTO Chat_rooms (id, game_id, name, `lock`, max_post, remaining_post) VALUES
 (700,602,'Md room','On',5,0),(701,602,'Md secure room','Secure',5,0);
INSERT INTO Physics_processing (game_id, type, frequency, minute) VALUES (609,'movement','hourly',5);
INSERT INTO Bgg_actions (kind, game_id, requested_by) VALUES ('player_list',607,1090);
INSERT INTO Games (id, number, title, status, thread_id, phase, day, auto_vt, updated_tally, posts_collected_at) VALUES
 (2950,NULL,'Md recount','In Progress',129500,'day',2,'lhv',0,'2026-12-25 12:00:00'),
 (2951,NULL,'Md recount off','In Progress',129501,'day',2,'No',0,'2026-12-25 12:00:00');
INSERT INTO Moderators (user_id, game_id) VALUES (1090,2950),(1091,2950),(1090,2951);
INSERT INTO Seats (id, game_id, role_id) VALUES (295001,2950,1);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (295001,2950,1092,1);

-- ---------------------------------------------------------------------------
-- Fun Statistics (step 5.4b; test/db/api-stats.test.ts). Before the 5.4a
-- block, so the jobs branch's section at the end merges cleanly. Each stat is
-- worked out over the whole test database; the tests look only at these.
--   Users: 1080 StEvil (an Evil seat in 580-589, all won; and in running games
--   590 and 591, whose winners are already set), 1081 StLast (took over
--   StFirst's Good seat in 580-589 on day 1; it was day killed), 1082 StFirst
--   (replaced in 580-589), 1083 StAlive (a Good seat in 580-589, no death
--   recorded), 1084 StVoted (day-kill votes), 1085 StReader (in nothing).
--   Games: 580-589 Finished, Evil won (580: private aliases); 590 In
--   Progress, private aliases, winner already set; 591 a numbered sub-thread
--   of 590 with a winner; 592 an unnumbered sub-thread of 580; 593 In
--   Progress, no aliases.
--   Rooms: 690 in 580, 691 in 590, 692 in 591, 693 in 592. StEvil's messages:
--   2 in 690, 3 in 691, 1 in 692, 1 in 693 (counted: 690 and 693).
--   Votes on StVoted: 4 on day 2 of 580 (counted: Finished), 3 on day 1 of 590
--   (not: running, private aliases), 2 and one taken back on day 1 of 593
--   (counted: running, no aliases).
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (1080,'StEvil',3),(1081,'StLast',3),(1082,'StFirst',3),(1083,'StAlive',3),
 (1084,'StVoted',3),(1085,'StReader',3);
INSERT INTO Games (id, number, title, status, winner, thread_id, parent_game_id, deadline_speed, swf, start_date, end_date, complex, alias_display) VALUES
 (580,9580,'St game 1','Finished','Evil',1580,NULL,'Standard','No','2026-01-01 00:00:00','2026-02-01 00:00:00','Low','Private'),
 (581,9581,'St game 2','Finished','Evil',1581,NULL,'Standard','No','2026-01-01 00:00:00','2026-02-01 00:00:00','Low','None'),
 (582,9582,'St game 3','Finished','Evil',1582,NULL,'Standard','No','2026-02-01 00:00:00','2026-03-01 00:00:00','Low','None'),
 (583,9583,'St game 4','Finished','Evil',1583,NULL,'Standard','No','2026-02-01 00:00:00','2026-03-01 00:00:00','Low','None'),
 (584,9584,'St game 5','Finished','Evil',1584,NULL,'Standard','No','2026-03-01 00:00:00','2026-04-01 00:00:00','Low','None'),
 (585,9585,'St game 6','Finished','Evil',1585,NULL,'Standard','No','2026-03-01 00:00:00','2026-04-01 00:00:00','Low','None'),
 (586,9586,'St game 7','Finished','Evil',1586,NULL,'Standard','No','2026-04-01 00:00:00','2026-05-01 00:00:00','Low','None'),
 (587,9587,'St game 8','Finished','Evil',1587,NULL,'Standard','No','2026-04-01 00:00:00','2026-05-01 00:00:00','Low','None'),
 (588,9588,'St game 9','Finished','Evil',1588,NULL,'Standard','No','2026-05-01 00:00:00','2026-06-01 00:00:00','Low','None'),
 (589,9589,'St game 10','Finished','Evil',1589,NULL,'Standard','No','2026-05-01 00:00:00','2026-06-01 00:00:00','Low','None'),
 (590,9590,'St running','In Progress','Good',1590,NULL,'Standard','No',NOW() - INTERVAL 5 DAY,NULL,'High','Private'),
 (591,9591,'St running talk','Sub-Thread','Good',1591,590,'Standard','No',NULL,NULL,'High','None'),
 (592,NULL,'St finished talk','Sub-Thread','',1592,580,'Standard','No',NULL,NULL,'Low','None'),
 (593,9593,'St running open','In Progress','',1593,NULL,'Standard','No',NOW() - INTERVAL 5 DAY,NULL,'Low','None');
INSERT INTO Seats (id, game_id, role_id, role_name, side, death_phase) VALUES
 (58001,580,2,'Wolf','Evil',NULL),(58002,580,1,'Villager','Good','Day'),(58003,580,1,'Villager','Good',NULL),
 (58101,581,2,'Wolf','Evil',NULL),(58102,581,1,'Villager','Good','Day'),(58103,581,1,'Villager','Good',NULL),
 (58201,582,2,'Wolf','Evil',NULL),(58202,582,1,'Villager','Good','Day'),(58203,582,1,'Villager','Good',NULL),
 (58301,583,2,'Wolf','Evil',NULL),(58302,583,1,'Villager','Good','Day'),(58303,583,1,'Villager','Good',NULL),
 (58401,584,2,'Wolf','Evil',NULL),(58402,584,1,'Villager','Good','Day'),(58403,584,1,'Villager','Good',NULL),
 (58501,585,2,'Wolf','Evil',NULL),(58502,585,1,'Villager','Good','Day'),(58503,585,1,'Villager','Good',NULL),
 (58601,586,2,'Wolf','Evil',NULL),(58602,586,1,'Villager','Good','Day'),(58603,586,1,'Villager','Good',NULL),
 (58701,587,2,'Wolf','Evil',NULL),(58702,587,1,'Villager','Good','Day'),(58703,587,1,'Villager','Good',NULL),
 (58801,588,2,'Wolf','Evil',NULL),(58802,588,1,'Villager','Good','Day'),(58803,588,1,'Villager','Good',NULL),
 (58901,589,2,'Wolf','Evil',NULL),(58902,589,1,'Villager','Good','Day'),(58903,589,1,'Villager','Good',NULL),
 (59001,590,2,'Wolf','Evil',NULL),(59101,591,2,'Wolf','Evil',NULL),(59301,593,1,'Villager','Good',NULL);
INSERT INTO Players (seat_id, game_id, user_id, holder_number, period, number) VALUES
 (58001,580,1080,1,NULL,NULL),(58002,580,1082,1,NULL,NULL),(58002,580,1081,2,'Day',1),(58003,580,1083,1,NULL,NULL),
 (58101,581,1080,1,NULL,NULL),(58102,581,1082,1,NULL,NULL),(58102,581,1081,2,'Day',1),(58103,581,1083,1,NULL,NULL),
 (58201,582,1080,1,NULL,NULL),(58202,582,1082,1,NULL,NULL),(58202,582,1081,2,'Day',1),(58203,582,1083,1,NULL,NULL),
 (58301,583,1080,1,NULL,NULL),(58302,583,1082,1,NULL,NULL),(58302,583,1081,2,'Day',1),(58303,583,1083,1,NULL,NULL),
 (58401,584,1080,1,NULL,NULL),(58402,584,1082,1,NULL,NULL),(58402,584,1081,2,'Day',1),(58403,584,1083,1,NULL,NULL),
 (58501,585,1080,1,NULL,NULL),(58502,585,1082,1,NULL,NULL),(58502,585,1081,2,'Day',1),(58503,585,1083,1,NULL,NULL),
 (58601,586,1080,1,NULL,NULL),(58602,586,1082,1,NULL,NULL),(58602,586,1081,2,'Day',1),(58603,586,1083,1,NULL,NULL),
 (58701,587,1080,1,NULL,NULL),(58702,587,1082,1,NULL,NULL),(58702,587,1081,2,'Day',1),(58703,587,1083,1,NULL,NULL),
 (58801,588,1080,1,NULL,NULL),(58802,588,1082,1,NULL,NULL),(58802,588,1081,2,'Day',1),(58803,588,1083,1,NULL,NULL),
 (58901,589,1080,1,NULL,NULL),(58902,589,1082,1,NULL,NULL),(58902,589,1081,2,'Day',1),(58903,589,1083,1,NULL,NULL),
 (59001,590,1080,1,NULL,NULL),(59101,591,1080,1,NULL,NULL),(59301,593,1084,1,NULL,NULL);
INSERT INTO Chat_rooms (id, game_id, name) VALUES (690,580,'St finished'),(691,590,'St running'),(692,591,'St running talk'),
 (693,592,'St finished talk');
INSERT INTO Chat_messages (id, room_id, user_id, message) VALUES
 (69001,690,1080,'a'),(69002,690,1080,'b'),(69101,691,1080,'c'),(69102,691,1080,'d'),(69103,691,1080,'e'),
 (69201,692,1080,'f'),(69301,693,1080,'g');
INSERT INTO Tally (game_id, day, voter, votee, vote_article, vote_count, unvote) VALUES
 (580,2,1080,1084,580201,1,0),(580,2,1081,1084,580202,2,0),(580,2,1082,1084,580203,3,0),(580,2,1083,1084,580204,4,0),
 (590,1,1080,1084,590101,1,0),(590,1,1081,1084,590102,2,0),(590,1,1082,1084,590103,3,0),
 (593,1,1080,1084,593101,1,0),(593,1,1081,1084,593102,2,0),(593,1,1082,1084,593103,3,1);

-- ---------------------------------------------------------------------------
-- Players and their pages (step 5.4a; test/db/api-players.test.ts). Before
-- the 5.3 block, so the jobs branch's section at the end merges cleanly.
--   Users: 1070 PlMod (moderates 570-574, 577, 578), 1071 PlAnn (the
--   player whose pages are read), 1072 PlBob (replaced Ann in 571), 1073
--   PlOut (no games), 1074 PlStaff (level 2), 1075 PlAdmin (level 1), 1076
--   PlBlocked (level 0), 1077 PlCara, 1078 PlPass (changes her password).
--   Games: 570 Finished, Good won (Ann Good: Won); 571 Finished, Good won,
--   Ann's Evil seat taken over by Bob on day 2 (Lost); 572 In Progress (Ann
--   the Seer); 573 Sign-up; 574 a numbered sub-thread of 572 with a winner
--   already (its roles and result must stay hidden); 576 Canceled (a role);
--   577 Finished, Ann in two seats; 578 an unnumbered sub-thread of 570.
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (1070,'PlMod',3),(1071,'PlAnn',3),(1072,'PlBob',3),(1073,'PlOut',3),
 (1074,'PlStaff',2),(1075,'PlAdmin',1),(1076,'PlBlocked',0),(1077,'PlCara',3),(1078,'PlPass',3);
INSERT INTO Games (id, number, title, status, winner, thread_id, parent_game_id, deadline_speed, swf, start_date, end_date, complex) VALUES
 (570,9570,'Pl first','Finished','Good',1570,NULL,'Standard','No','2026-01-01 00:00:00','2026-03-01 00:00:00','Low'),
 (571,9571,'Pl second','Finished','Good',1571,NULL,'Standard','No','2026-02-01 00:00:00','2026-04-01 00:00:00','Low'),
 (572,9572,'Pl running','In Progress','',1572,NULL,'Standard','No',NOW() - INTERVAL 5 DAY,NULL,'High'),
 (573,NULL,'Pl signup','Sign-up','',1573,NULL,'Standard','Yes',NULL,NULL,'Newbie'),
 (574,9574,'Pl running talk','Sub-Thread','Good',1574,572,'Standard','No',NULL,NULL,'High'),
 (576,9576,'Pl canceled','Canceled','',1576,NULL,'Standard','No',NULL,NULL,'Medium'),
 (577,9577,'Pl twice','Finished','Evil',1577,NULL,'Standard','No','2026-03-01 00:00:00','2026-05-01 00:00:00','Medium'),
 (578,NULL,'Pl first talk','Sub-Thread','',1578,570,'Standard','No',NULL,NULL,'Low');
INSERT INTO Moderators (user_id, game_id, comment) VALUES
 (1070,570,'great <script>x()</script>game'),(1070,571,NULL),(1070,572,NULL),(1070,573,NULL),(1070,574,NULL),(1070,577,NULL),(1070,578,NULL);
INSERT INTO Seats (id, game_id, role_id, role_name, side, death_phase, death_day) VALUES
 (57001,570,1,'Seer','Good','Day',3),(57002,570,2,'Wolf','Evil','Night',2),(57003,570,1,'Baker','Good',NULL,NULL),
 (57101,571,2,'Alpha','Evil','Day',4),(57102,571,1,'Smith','Good',NULL,NULL),
 (57201,572,1,'Seer','Good',NULL,NULL),(57202,572,2,'Wolf','Evil',NULL,NULL),
 (57301,573,1,NULL,NULL,NULL,NULL),
 (57401,574,2,'Alpha','Evil',NULL,NULL),
 (57601,576,2,'Wolf','Evil',NULL,NULL),
 (57701,577,1,'Seer','Good','Night',1),(57702,577,2,'Wolf','Evil',NULL,NULL),(57703,577,1,'Baker','Good',NULL,NULL);
INSERT INTO Players (seat_id, game_id, user_id, holder_number, period, number, comment) VALUES
 (57001,570,1071,1,NULL,NULL,'my <b>best</b> game'),(57002,570,1072,1,NULL,NULL,NULL),(57003,570,1077,1,NULL,NULL,NULL),
 (57101,571,1071,1,NULL,NULL,NULL),(57101,571,1072,2,'Day',2,'took over'),(57102,571,1077,1,NULL,NULL,NULL),
 (57201,572,1071,1,NULL,NULL,NULL),(57202,572,1077,1,NULL,NULL,NULL),
 (57301,573,1071,1,NULL,NULL,NULL),
 (57401,574,1071,1,NULL,NULL,NULL),
 (57601,576,1071,1,NULL,NULL,NULL),
 (57701,577,1071,1,NULL,NULL,NULL),(57702,577,1077,1,NULL,NULL,NULL),(57703,577,1072,1,NULL,NULL,NULL),
 (57703,577,1071,2,'Day',2,NULL);
INSERT INTO Posts (article_id, game_id, user_id, time_stamp, text) VALUES
 (570001,570,1071,'2026-01-02 00:00:00','one'),(570002,570,1071,'2026-01-03 00:00:00','two'),
 (570003,570,1070,'2026-01-03 00:00:00','mod post');
INSERT INTO Wolfy_players (award_id, user_id, award_post, year) VALUES (1,1071,57001,2025);
INSERT INTO Wolfy_games (award_id, game_id, award_post, year) VALUES (1,570,57002,2026);
INSERT INTO Wotw (user_id, num, start_date, thread_id) VALUES (1071,9001,'2025-01-06',590001),(1071,9002,'2025-06-02',590002);
INSERT INTO Bio (user_id, rl_name, email_addr, location, b_date, gender, time_zone, family, comments, max_messages, chat_color) VALUES
 (1071,'Ann Example','ann@example.com','Somewhere','1990-01-01','F','R','two cats','hi <script>x()</script><a href="https://example.com/">site</a>',50,'#123456');

-- ---------------------------------------------------------------------------
-- The game page (step 5.3; test/db/api-game.test.ts). Before the 5.2 block,
-- so the jobs branch's section at the end merges without overlap.
--   Users: 1050 PageMod (moderates 560-564), 1051 PageA (seat 56001), 1052
--   PageFirst, 1053 PageMiddle, 1054 PageNow (seat 56002's holders 1, 2, 3),
--   1055 PageOut (no seat), 1056 PageStaff (level 2), 1057 PageAdmin
--   (level 1), 1058 PageBlocked (level 0), 1059 PageGuest (posts without a
--   seat), 1060 PageDead (seat 56003, dead day 1).
--   Games: 560 In Progress, private aliases, votes by alias, missing-player
--   warning 24 h, two collection slots; 561 its sub-thread; 562 Finished,
--   public aliases, Good won, a Wolfy; 563 its sub-thread (with a seat);
--   564 Sign-up (a seat to confirm); 565 Canceled.
--   Posts 560001-560005 in 560 (560002 Cassandra's first tally post); rooms
--   680 (PageA's), 681 (seat 56002's) in 560, 682 in 562.
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (1050,'PageMod',3),(1051,'PageA',3),(1052,'PageFirst',3),(1053,'PageMiddle',3),
 (1054,'PageNow',3),(1055,'PageOut',3),(1056,'PageStaff',2),(1057,'PageAdmin',1),(1058,'PageBlocked',0),(1059,'PageGuest',3),
 (1060,'PageDead',3);
INSERT INTO Games (id, number, title, status, winner, thread_id, parent_game_id, deadline_speed, swf, start_date, end_date,
                   aprox_length, max_players, day, phase, lynch_time, na_deadline, complex, description, auto_vt,
                   vote_by_alias, alias_display, missing_hr) VALUES
 (560,9560,'Page running','In Progress','',1560,NULL,'Standard','No',NOW() - INTERVAL 10 DAY,NULL,30,12,1,'day','18:00:00','10:00:00',
  'High','Rules <a href="https://example.com/r">here</a><script>alert(1)</script>','lhlv','Yes','Private',24),
 (561,NULL,'Page wolves talk','Sub-Thread','',1561,560,'Standard','No',NULL,NULL,NULL,NULL,0,'night',NULL,NULL,'High',NULL,'No','No','None',NULL),
 (562,9562,'Page finished','Finished','Good',1562,NULL,'Standard','No','2026-01-01 00:00:00','2026-02-01 00:00:00',NULL,12,5,'day','18:00:00','10:00:00',
  'Medium',NULL,'No','No','Public',NULL),
 (563,NULL,'Page finished talk','Sub-Thread','',1563,562,'Standard','No',NULL,NULL,NULL,NULL,0,'night',NULL,NULL,'Medium',NULL,'No','No','None',NULL),
 (564,NULL,'Page signup','Sign-up','',1564,NULL,'Fast','No',NOW() + INTERVAL 3 DAY,NULL,NULL,10,0,'night',NULL,NULL,'Low',NULL,'No','No','None',NULL),
 (565,NULL,'Page canceled','Canceled','',1565,NULL,'Standard','No',NULL,NULL,NULL,10,0,'night',NULL,NULL,'Medium',NULL,'No','No','None',NULL);
UPDATE Games SET day_length = '01:30:00', night_length = '00:45:00' WHERE id = 564;
INSERT INTO Auto_dusk (game_id, mon, tue, wed, thu, fri, sat, sun) VALUES (560,1,0,1,0,1,0,0);
UPDATE Games SET posts_collected_at = NOW() - INTERVAL 30 MINUTE WHERE id = 560;
INSERT INTO Moderators (user_id, game_id) VALUES (1050,560),(1050,561),(1050,562),(1050,563),(1050,564);
INSERT INTO Wolfy_games (award_id, game_id, award_post, year) VALUES (1,562,5620001,2026);
INSERT INTO AM_roles (id, template_id, role_id, side, `attribute`) VALUES (560,1,1,'Good',NULL);
INSERT INTO Seats (id, game_id, role_id, role_name, side, result_override, automod_role_id, mod_comment, death_phase, death_day,
                   need_replace, need_to_confirm, player_alias, alias_color) VALUES
 (56001,560,1,'Seer','Good',NULL,NULL,'watch <script>x()</script>her',NULL,NULL,NULL,NULL,'Wolf One','#aa0000'),
 (56002,560,2,'Alpha','Evil',NULL,NULL,NULL,'Alive',NULL,NULL,NULL,'Wolf Two','#000000'),
 (56003,560,1,'Baker','Good',NULL,NULL,NULL,'Day',1,NULL,NULL,'Wolf Three','#000000'),
 (56101,561,2,'Alpha','Evil',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'#000000'),
 (56201,562,1,'Seer','Good','Lost',560,'good game',NULL,NULL,NULL,NULL,'Star','#000000'),
 (56301,563,2,'Hidden','Evil',NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,'#000000'),
 (56401,564,1,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,1,NULL,'#000000');
INSERT INTO Players (seat_id, game_id, user_id, holder_number, period, number) VALUES
 (56001,560,1051,1,NULL,NULL),(56002,560,1052,1,NULL,NULL),(56002,560,1053,2,'Day',1),(56002,560,1054,3,'Night',1),
 (56003,560,1060,1,NULL,NULL),(56101,561,1054,1,NULL,NULL),(56201,562,1051,1,NULL,NULL),(56301,563,1051,1,NULL,NULL),
 (56401,564,1051,1,NULL,NULL);
INSERT INTO Posts (article_id, game_id, user_id, time_stamp, text) VALUES
 (560001,560,1051,NOW() - INTERVAL 3 DAY,'hello all'),
 (560002,560,306,NOW() - INTERVAL 50 HOUR,'The Cassandra Automatic Vote Tally System is on'),
 (560003,560,1051,NOW() - INTERVAL 49 HOUR,'<b>[vote PageNow]</b>'),
 (560004,560,1054,NOW() - INTERVAL 2 HOUR,'<b>[vote nightfall]</b><img src="https://media.giphy.com/x.gif">'),
 (560005,560,1059,NOW() - INTERVAL 1 HOUR,'<p onclick="x()">just watching</p>');
INSERT INTO Votes (game_id, article_id, day, voter, votee, type, misc, valid, edited) VALUES
 (560,560003,1,1051,1054,'vote',NULL,1,0),
 (560,560004,1,1054,NULL,'vote','nightfall',1,0),
 (560,560005,1,1059,1051,'vote',NULL,0,1);
INSERT INTO Tally (game_id, day, voter, votee, vote_article, vote_count) VALUES (560,1,1051,1054,560003,1);
INSERT INTO Timezones (zone, GMT, description) VALUES ('R',-5,'Eastern Standard'),('S',-6,'Central Standard'),('A',1,'Central European');
INSERT INTO Bio (user_id, time_zone) VALUES (1050,'S'),(1051,'R'),(1055,'A'),(1059,'');
INSERT INTO Chat_rooms (id, game_id, name, `lock`, created) VALUES
 (680,560,'Page town','Off',NOW() - INTERVAL 10 DAY),(681,560,'Page wolves','Off',NOW() - INTERVAL 10 DAY),
 (682,562,'Page old room','Off','2026-01-01 00:00:00');
INSERT INTO Chat_users (room_id, seat_id, user_id, alias, color, open, close) VALUES
 (680,56001,NULL,NULL,'#000000',NOW() - INTERVAL 10 DAY,NULL),
 (681,56002,NULL,NULL,'#000000',NOW() - INTERVAL 10 DAY,NULL),
 (682,56201,NULL,NULL,'#000000','2026-01-01 00:00:00',NULL);
INSERT INTO Chat_messages (id, room_id, user_id, seat_id, message, post_time) VALUES
 (68001,680,1051,56001,'town talk',NOW() - INTERVAL 2 HOUR),
 (68101,681,1054,56002,'wolf talk',NOW() - INTERVAL 2 HOUR),(68102,681,1054,56002,'more',NOW() - INTERVAL 1 HOUR),
 (68201,682,1051,56201,'old talk','2026-01-10 00:00:00');

-- ---------------------------------------------------------------------------
-- The front page, game lists, sign-ups, my games, active people and search
-- (step 5.2; test/db/api-games.test.ts). Fixed dates far ahead, so the
-- recently-ended panel always starts with these.
--   Users: 1030 ListMod (moderates 540-543 and 549), 1031 ListPlayer
--   (living seats in 540, 541, 542 and 549), 1032 ListFirst (replaced out of
--   seat 54002), 1033 ListSecond (holds 54002 now), 1034 ListDead (dead in
--   540), 1035 ListBlocked (level 0), 1036 'List_Under', 1037 'ListPct%'.
--   Games: 540 In Progress Fast; 541 In Progress Standard (Auto_dusk Mon-Fri,
--   a seat needing a replacement); 542 its sub-thread; 543 In Progress with
--   no number; 544 Evil, 545 Good, 546 Other wins; 547 Good win with a seat
--   whose side was never set; 548 Finished with no number; 549 Sign-up;
--   551 Canceled.
--   Rooms: 670 in 541 (unread for ListPlayer), 671 in sub-thread 542 (unread),
--   672 in 540 (read to the end).
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (1030,'ListMod',3),(1031,'ListPlayer',3),(1032,'ListFirst',3),
 (1033,'ListSecond',3),(1034,'ListDead',3),(1035,'ListBlocked',0),(1036,'List_Under',3),(1037,'ListPct%',3);
INSERT INTO Games (id, number, title, status, winner, thread_id, parent_game_id, deadline_speed, swf, start_date, end_date,
                   max_players, day, phase, lynch_time, na_deadline, day_length, night_length, complex) VALUES
 (540,9540,'List fast running','In Progress','',1540,NULL,'Fast','No','2026-01-01 00:00:00',NULL,10,2,'day',NULL,NULL,'00:30:00','00:15:00','Low'),
 (541,9541,'List standard running','In Progress','',1541,NULL,'Standard','No','2026-01-02 00:00:00',NULL,10,3,'night','18:00:00','10:00:00',NULL,NULL,'High'),
 (542,NULL,'List sub talk','Sub-Thread','',1542,541,'Standard','No',NULL,NULL,NULL,0,'night',NULL,NULL,NULL,NULL,'Medium'),
 (543,NULL,'List unnumbered','In Progress','',1543,NULL,'Standard','No','2026-01-03 00:00:00',NULL,10,1,'day','18:00:00','10:00:00',NULL,NULL,'Medium'),
 (544,9544,'List evil win','Finished','Evil',1544,NULL,'Standard','No','2029-12-01 00:00:00','2030-01-04 00:00:00',10,5,'day','18:00:00','10:00:00',NULL,NULL,'Medium'),
 (545,9545,'List good win','Finished','Good',1545,NULL,'Standard','No','2029-12-01 00:00:00','2030-01-03 00:00:00',10,5,'day','18:00:00','10:00:00',NULL,NULL,'Medium'),
 (546,9546,'List other win','Finished','Other',1546,NULL,'Standard','No','2029-12-01 00:00:00','2030-01-02 00:00:00',10,5,'day','18:00:00','10:00:00',NULL,NULL,'Medium'),
 (547,9547,'List missing info','Finished','Good',1547,NULL,'Standard','No','2029-12-01 00:00:00','2030-01-01 00:00:00',10,5,'day','18:00:00','10:00:00',NULL,NULL,'Medium'),
 (548,NULL,'List unnumbered end','Finished','Evil',1548,NULL,'Standard','No','2029-12-01 00:00:00','2030-01-05 00:00:00',10,5,'day',NULL,NULL,NULL,NULL,'Medium'),
 (549,NULL,'List signup','Sign-up','',1549,NULL,'Standard','No',NOW() + INTERVAL 5 DAY,NULL,12,0,'night','18:00:00','10:00:00',NULL,NULL,'Newbie'),
 (551,NULL,'List canceled','Canceled','',1551,NULL,'Standard','No',NULL,NULL,12,0,'night',NULL,NULL,NULL,NULL,'Medium');
INSERT INTO Auto_dusk (game_id, mon, tue, wed, thu, fri, sat, sun) VALUES (541,1,1,1,1,1,0,0);
INSERT INTO Moderators (user_id, game_id) VALUES (1030,540),(1030,541),(1030,542),(1030,543),(1030,544),(1030,545),
 (1030,546),(1030,547),(1030,549);
INSERT INTO Seats (id, game_id, role_id, side, death_phase, death_day, need_replace) VALUES
 (54001,540,2,'Evil',NULL,NULL,NULL),(54002,540,1,'Good',NULL,NULL,NULL),(54003,540,1,'Good','Day',1,NULL),
 (54101,541,1,'Good',NULL,NULL,NULL),(54102,541,1,'Good',NULL,NULL,1),
 (54201,542,1,'Good','Alive',NULL,NULL),
 (54401,544,2,'Evil',NULL,NULL,NULL),(54501,545,2,'Evil',NULL,NULL,NULL),(54601,546,2,'Other',NULL,NULL,NULL),
 (54701,547,2,'Evil',NULL,NULL,NULL),(54702,547,2,NULL,NULL,NULL,NULL),
 (54901,549,1,NULL,NULL,NULL,NULL);
INSERT INTO Players (seat_id, game_id, user_id, holder_number, period, number) VALUES
 (54001,540,1031,1,NULL,NULL),(54002,540,1032,1,NULL,NULL),(54002,540,1033,2,'Day',1),(54003,540,1034,1,NULL,NULL),
 (54101,541,1031,1,NULL,NULL),(54102,541,1034,1,NULL,NULL),
 (54201,542,1031,1,NULL,NULL),
 (54401,544,1031,1,NULL,NULL),(54501,545,1031,1,NULL,NULL),
 (54901,549,1031,1,NULL,NULL);
INSERT INTO Chat_rooms (id, game_id, name, `lock`, created) VALUES
 (670,541,'List town','Off','2026-01-02 00:00:00'),(671,542,'List sub room','Off','2026-01-02 00:00:00'),
 (672,540,'List fast room','Off','2026-01-01 00:00:00');
INSERT INTO Chat_users (room_id, seat_id, user_id, alias, color, open, close) VALUES
 (670,54101,NULL,NULL,'#000000','2026-01-02 00:00:00',NULL),
 (671,54201,NULL,NULL,'#000000','2026-01-02 00:00:00',NULL),
 (672,54001,NULL,NULL,'#000000','2026-01-01 00:00:00',NULL);
INSERT INTO Chat_messages (id, room_id, user_id, seat_id, message, post_time) VALUES
 (67001,670,1030,NULL,'town news',NOW() - INTERVAL 1 HOUR),
 (67101,671,1030,NULL,'sub news',NOW() - INTERVAL 1 HOUR),
 (67201,672,1031,54001,'all read',NOW() - INTERVAL 1 HOUR);
INSERT INTO Chat_reads (user_id, room_id, last_read_id) VALUES (1031,672,67201);

-- The admin pages (step 5.6; test/db/api-admin.test.ts): two admins, staff,
-- a player, a player whose level the tests change, and a blocked account.
-- The test sets their passwords and puts the levels back when it ends.
INSERT INTO Users (id, name, level) VALUES (1120,'AdAdmin',1),(1121,'AdAdminTwo',1),(1122,'AdStaff',2),(1123,'AdPlayer',3),
 (1124,'AdTarget',3),(1125,'AdBlocked',0);

-- Physics setup (step 5.7; test/db/api-physics.test.ts). The tests build
-- the world through the API; this is only who and where.
--   Users: 1130 PhMod (moderates every game here but 735), 1131 PhCoMod
--   (co-moderates 730, moderates 735), 1132 PhA, 1133 PhB, 1134 PhRep (steps
--   into PhA's seat), 1135 PhOut (in nothing), 1136 PhStaff (level 2), 1137
--   PhAdmin (level 1), 1138 PhBlocked (level 0).
--   Games: 730 In Progress, day 1: PhA 73001 (mod chat 7360), PhB 73002 (mod
--   chat 7361); 731 Sign-up with PhA's seat 73101; 732 Finished; 734 a
--   sub-thread of 730; 735 In Progress (PhCoMod's, a world
--   to copy); 736 Canceled.
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (1130,'PhMod',3),(1131,'PhCoMod',3),(1132,'PhA',3),(1133,'PhB',3),(1134,'PhRep',3),
 (1135,'PhOut',3),(1136,'PhStaff',2),(1137,'PhAdmin',1),(1138,'PhBlocked',0);
INSERT INTO Games (id, number, title, status, winner, thread_id, deadline_speed, start_date, end_date, max_players, phase, day, parent_game_id) VALUES
 (730,9730,'Ph running','In Progress','',1730,'Standard','2026-12-01 18:00:00',NULL,NULL,'day',1,NULL),
 (731,NULL,'Ph signup','Sign-up','',1731,'Standard','2027-03-01 18:00:00',NULL,NULL,'night',0,NULL),
 (732,9732,'Ph finished','Finished','Good',1732,'Standard','2026-01-01 18:00:00','2026-02-01 18:00:00',NULL,'day',4,NULL),
 (734,NULL,'Ph sub','Sub-Thread','',1734,'Standard','2026-12-01 18:00:00',NULL,NULL,'day',1,730),
 (735,9735,'Ph source','In Progress','',1735,'Standard','2026-12-01 18:00:00',NULL,NULL,'day',1,NULL),
 (736,NULL,'Ph canceled','Canceled','',1736,'Standard','2027-03-01 18:00:00',NULL,NULL,'night',0,NULL);
INSERT INTO Moderators (user_id, game_id) VALUES (1130,730),(1131,730),(1130,731),(1130,732),(1130,734),(1131,734),(1131,735),(1130,736);
INSERT INTO Chat_rooms (id, game_id, name, created) VALUES (7360,730,'Mod chat - PhA','2026-12-01 18:00:00'),(7361,730,'Mod chat - PhB','2026-12-01 18:00:00');
INSERT INTO Seats (id, game_id, role_id, alias_color, modchat_id) VALUES (73001,730,1,'#000000',7360),(73002,730,1,'#000000',7361),(73101,731,1,'#000000',NULL);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (73001,730,1132,1),(73002,730,1133,1),(73101,731,1132,1);
INSERT INTO Locations (id, game_id, name, description) VALUES (7350,735,'Source hall','<b>big</b>'),(7351,735,'Source yard',NULL);
INSERT INTO Item_templates (id, game_id, name, visibility, mobility) VALUES (7352,735,'Source key','obvious','mobile');
INSERT INTO Exits (id, game_id, name, template_id) VALUES (7353,735,'Source door',7352);
INSERT INTO Loc_exits (loc_from_id, loc_to_id, exit_id) VALUES (7350,7351,7353),(7351,7350,7353);
INSERT INTO Items (id, template_id, game_id, name, loc_id) VALUES (7354,7352,735,'Source key 1',7351);

-- Saved choices and player notes (step 7.0; test/db/api-prefs.test.ts).
--   Users: 1140 PnA (writes notes), 1141 PnB, 1142 PnMod (moderates every
--   game here), 1143 PnAdmin (level 1), 1144 PnBlocked (level 0), 1145 PnRep
--   (steps into PnB's seat in 740).
--   Games: 740 In Progress (PnA 74001, PnB 74002); 741 In Progress (PnA
--   74101: a seat of another game); 742 Sign-up (PnB 74201: leaves); 743
--   Sign-up (PnB 74301: the game is deleted).
--   Room 7401 in 740 (step 7.5, the browser chat tests): PnA's and PnB's seats;
--   PnA's seat 74001 has one action, view (living targets).
--   Game 744 (step 5b, the browser physics order test e2e/physicsOrders.spec.ts):
--   In Progress, physics with no schedule (orders wait for the moderator); PnA
--   74401 and PnB 74402 stand in 7440 Pn hall, beside 7441 Pn yard through exit
--   7440 Pn door; item 7440 Pn lamp (mobile) lies in the hall, PnA holds 7441
--   Pn note (nonphys). Rooms 7440 and 7441: PnA's and PnB's mod chats (the chat
--   page's Game Orders tab shows only beside a room; order lines go there).
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (1140,'PnA',3),(1141,'PnB',3),(1142,'PnMod',3),(1143,'PnAdmin',1),(1144,'PnBlocked',0),
 (1145,'PnRep',3);
INSERT INTO Games (id, number, title, status, winner, thread_id, deadline_speed, start_date, end_date, max_players, phase, day, parent_game_id) VALUES
 (740,9740,'Pn running','In Progress','',1740,'Standard','2026-12-01 18:00:00',NULL,NULL,'day',1,NULL),
 (741,9741,'Pn other','In Progress','',1741,'Standard','2026-12-01 18:00:00',NULL,NULL,'day',1,NULL),
 (742,NULL,'Pn signup','Sign-up','',1742,'Standard','2027-03-01 18:00:00',NULL,NULL,'night',0,NULL),
 (743,NULL,'Pn doomed','Sign-up','',1743,'Standard','2027-03-01 18:00:00',NULL,NULL,'night',0,NULL);
INSERT INTO Moderators (user_id, game_id) VALUES (1142,740),(1142,741),(1142,742),(1142,743);
INSERT INTO Seats (id, game_id, role_id, alias_color) VALUES (74001,740,1,'#000000'),(74002,740,1,'#000000'),(74101,741,1,'#000000'),
 (74201,742,1,'#000000'),(74301,743,1,'#000000');
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (74001,740,1140,1),(74002,740,1141,1),(74101,741,1140,1),
 (74201,742,1141,1),(74301,743,1141,1);
INSERT INTO Chat_rooms (id, game_id, name) VALUES (7401,740,'Pn wolves');
INSERT INTO Chat_users (room_id, seat_id) VALUES (7401,74001),(7401,74002);
INSERT INTO Chat_users (room_id, user_id) VALUES (7401,1142);
UPDATE Seats SET game_action = 'alive', ga_desc = 'view' WHERE id = 74001;
INSERT INTO Games (id, number, title, status, winner, thread_id, deadline_speed, start_date, phase, day) VALUES
 (744,9744,'Pn physics','In Progress','',1744,'Standard','2026-12-01 18:00:00','day',1);
INSERT INTO Moderators (user_id, game_id) VALUES (1142,744);
INSERT INTO Locations (id, game_id, name, description) VALUES (7440,744,'Pn hall','<p>A drafty hall.</p>'),(7441,744,'Pn yard',NULL);
INSERT INTO Exits (id, game_id, name) VALUES (7440,744,'Pn door');
INSERT INTO Loc_exits (loc_from_id, loc_to_id, exit_id) VALUES (7440,7441,7440),(7441,7440,7440);
INSERT INTO Chat_rooms (id, game_id, name) VALUES (7440,744,'Mod chat - PnA'),(7441,744,'Mod chat - PnB');
INSERT INTO Seats (id, game_id, role_id, alias_color, loc_id, modchat_id) VALUES (74401,744,1,'#000000',7440,7440),(74402,744,1,'#000000',7440,7441);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (74401,744,1140,1),(74402,744,1141,1);
INSERT INTO Chat_users (room_id, seat_id) VALUES (7440,74401),(7441,74402);
INSERT INTO Chat_users (room_id, user_id) VALUES (7440,1142),(7441,1142);
INSERT INTO Items (id, game_id, name, visibility, mobility, loc_id, seat_id) VALUES
 (7440,744,'Pn lamp','obvious','mobile',7440,NULL),(7441,744,'Pn note','obvious','nonphys',NULL,74401);

-- ---------------------------------------------------------------------------
-- The jobs branch (rebuild/jobs, phase 6): ids 2000-2999.
-- Users 2001-2007, games 2001-2004: the vote scan (test/db/votes.test.ts).
--   2001: a day of votes, scanned as new games are (a replaced seat, a
--         nickname, nightfall, an unknown name with a comma, a day kill with
--         physics, a night kill that night orders were waiting for).
--   2002: the same kind of posts scanned as the Perl did; no game number.
--   2003: no vote counter.
--   2004: collected data for collector_reset_game.
-- Posts are game * 100 + n; locations and items 2001-2004.
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (2001,'Jv Mod',3),(2002,'Jv Alpha',3),(2003,'Jv Bravo',3),(2004,'Jv Charlie',3),
 (2005,'Jv Delta',3),(2006,'Jv Echo',3),(2007,'Jv Foxtrot',3);
INSERT INTO Vote_nicknames (id, user_id, nickname) VALUES (2001,2003,'jvb');
INSERT INTO Games (id, number, title, status, auto_vt, phase, day, vote_by_alias, allow_nightfall, allow_nolynch,
  phys_reset_moves, votes_scanned_to) VALUES
 (2001,2001,'Votes new','Unknown','lhlv','night',0,'No','Yes','Yes','dawn',NULL),
 (2002,NULL,'Votes Perl','Unknown','lhv','night',0,'No','Yes','Yes','none',NULL),
 (2003,2003,'Votes off','Unknown','No','night',0,'No','Yes','Yes','none',NULL),
 (2004,2004,'Votes reset','Unknown','lhlv','day',2,'No','Yes','Yes','none',200402);
INSERT INTO Moderators (user_id, game_id) VALUES (2001,2001),(2001,2002),(2001,2003),(2001,2004);
INSERT INTO Locations (id, game_id, name) VALUES (2001,2001,'Jv hall'),(2002,2002,'Jv hall');
INSERT INTO Seats (id, game_id, death_phase, death_day, loc_id, phys_moves) VALUES
 (200101,2001,NULL,NULL,NULL,2),(200102,2001,NULL,NULL,NULL,0),(200103,2001,NULL,NULL,NULL,0),(200104,2001,NULL,NULL,NULL,0),
 (200105,2001,NULL,NULL,2001,1),
 (200201,2002,NULL,NULL,NULL,0),(200202,2002,NULL,NULL,NULL,0),(200203,2002,NULL,NULL,NULL,0),(200204,2002,NULL,NULL,2002,0),
 (200301,2003,NULL,NULL,NULL,0),
 (200401,2004,'Night',1,NULL,0),(200402,2004,NULL,NULL,NULL,0);
INSERT INTO Players (seat_id, game_id, user_id, holder_number, period, number, started_at) VALUES
 (200101,2001,2002,1,NULL,NULL,NULL),(200102,2001,2003,1,NULL,NULL,NULL),(200103,2001,2004,1,NULL,NULL,NULL),
 (200104,2001,2005,1,NULL,NULL,NULL),(200104,2001,2007,2,'Day',1,'2026-01-02 12:00:00'),(200105,2001,2006,1,NULL,NULL,NULL),
 (200201,2002,2002,1,NULL,NULL,NULL),(200202,2002,2003,1,NULL,NULL,NULL),
 (200203,2002,2005,1,NULL,NULL,NULL),(200203,2002,2007,2,'Day',1,'2026-01-02 12:00:00'),(200204,2002,2006,1,NULL,NULL,NULL),
 (200301,2003,2002,1,NULL,NULL,NULL),
 (200401,2004,2002,1,NULL,NULL,NULL),(200402,2004,2003,1,NULL,NULL,NULL);
INSERT INTO Items (id, game_id, name, seat_id) VALUES (2001,2001,'Jv lamp',200105),(2002,2002,'Jv lamp',200204);
INSERT INTO Game_orders (id, user_id, seat_id, game_id, `desc`, target_id, target_daykill, user_text, day) VALUES
 (2001,2003,200102,2001,'watch',NULL,1,'',1);
UPDATE Games SET posts_collected_at = NOW() WHERE id IN (2001, 2004);
INSERT INTO Posts (article_id, game_id, user_id, time_stamp, text, num_edits) VALUES
 (200101,2001,2001,'2026-01-02 09:00:00','<b>[dawn]</b> Day 1 begins.',0),
 (200102,2001,2002,'2026-01-02 09:10:00','<b>[vote Jv Bravo]</b>',0),
 (200103,2001,2004,'2026-01-02 09:20:00','<b>[vote jvb]</b>',0),
 (200104,2001,2005,'2026-01-02 10:00:00','<b>[vote Jv Charlie]</b>',0),
 (200105,2001,2007,'2026-01-02 12:30:00','<b>[vote nightfall]</b>',0),
 (200106,2001,2003,'2026-01-02 12:40:00','<b>[vote qqqq, zzzz]</b>',0),
 (200107,2001,2001,'2026-01-02 13:00:00','<b>[killed Jv Echo]</b>',0),
 (200108,2001,2001,'2026-01-02 14:00:00','<b>[dusk]</b>',0),
 (200109,2001,2001,'2026-01-02 15:00:00','<b>[killed Jv Alpha]</b>',0),
 (200110,2001,1,'2026-01-02 15:10:00','not in this game: <b>[vote Jv Bravo]</b>',0),
 (200201,2002,2001,'2026-01-02 09:00:00','<b>[dawn]</b>',0),
 (200202,2002,2002,'2026-01-02 09:10:00','<b>[vote Jv Bravo]</b>',0),
 (200203,2002,2005,'2026-01-02 10:00:00','<b>[vote Jv Alpha]</b>',0),
 (200204,2002,2003,'2026-01-02 12:40:00','<b>[vote qqqq, zzzz]</b>',0),
 (200205,2002,2001,'2026-01-02 13:00:00','<b>[killed Jv Echo]</b>',0),
 (200301,2003,2002,'2026-01-02 09:10:00','<b>[vote Jv Bravo]</b>',0),
 (200401,2004,2001,'2026-01-02 09:00:00','<b>[dawn]</b>',0),
 (200402,2004,2003,'2026-01-02 09:10:00','<b>[vote Jv Alpha]</b>',0);
INSERT INTO Votes (game_id, article_id, day, voter, votee, type, misc, valid, edited) VALUES (2004,200402,2,2003,2002,'vote','',1,0);
INSERT INTO Tally (game_id, day, votee, voter, vote_article, vote_count) VALUES (2004,2,2002,2003,200402,1);
INSERT INTO Game_day_log (game_id, phase, day, change_time, article_id) VALUES (2004,'day',2,'2026-01-02 09:00:00',200401);
-- Users 2008-2015, game 2005: the tally (test/db/tally.test.ts): votes by
-- alias (one alias blank, one seat handed over, one seat dead before Day 1),
-- Day 1 and Day 2 of Tally rows.
INSERT INTO Users (id, name, level) VALUES (2008,'Jt Ann',3),(2009,'Jt Ben',3),(2010,'Jt Cal',3),(2011,'Jt Dee',3),
 (2012,'Jt Eve',3),(2013,'Jt Mod',3),(2014,'Jt Fay',3),(2015,'Jt Gus',3);
INSERT INTO Games (id, number, title, status, auto_vt, phase, day, vote_by_alias, lynch_time, na_deadline) VALUES
 (2005,2005,'Tally','Unknown','lhv','day',2,'Yes','19:00:00',NULL);
INSERT INTO Moderators (user_id, game_id) VALUES (2013,2005);
INSERT INTO Seats (id, game_id, death_phase, death_day, player_alias) VALUES
 (200501,2005,NULL,NULL,'Wolfish'),(200502,2005,NULL,NULL,'  '),(200503,2005,'',NULL,'Crow'),(200504,2005,'Alive',NULL,'Dove'),
 (200505,2005,'Night',0,'Fox'),(200506,2005,NULL,NULL,'Gull');
INSERT INTO Players (seat_id, game_id, user_id, holder_number, period, number, started_at) VALUES
 (200501,2005,2008,1,NULL,NULL,NULL),(200502,2005,2009,1,NULL,NULL,NULL),(200503,2005,2010,1,NULL,NULL,NULL),
 (200504,2005,2011,1,NULL,NULL,NULL),(200504,2005,2012,2,'Day',1,'2026-01-02 08:00:00'),
 (200505,2005,2014,1,NULL,NULL,NULL),(200506,2005,2015,1,NULL,NULL,NULL);
INSERT INTO Tally (game_id, day, votee, voter, vote_article, vote_count, unvote, unvote_article, nightfall, nightfall_article, misc) VALUES
 (2005,1,2009,2008,200501,1,1,200504,0,NULL,''),
 (2005,1,2010,2009,200502,2,0,NULL,0,NULL,''),
 (2005,1,2010,2012,200503,3,0,NULL,0,NULL,''),
 (2005,1,2010,2008,200504,4,0,NULL,1,200506,''),
 (2005,1,NULL,2010,200505,5,0,NULL,0,NULL,'nightfall'),
 (2005,2,2008,2009,200511,1,0,NULL,0,NULL,'');
-- Users 2016-2018, games 2006-2017: the post collector (test/db/collector.test.ts).
-- Day-kill times are set from the time the fixtures load (the due rule reads
-- the time of day). Game 2006 runs and was never collected; 2007 was
-- collected 3 minutes ago, its day kill far off; 2008 6 minutes ago; 2009 is
-- Fast; 2010's day kill is in 20 minutes, 2011's in 40, 2012's was 3 minutes
-- ago; 2013 is a sub-thread of 2006; 2014 a sub-thread of finished 2015,
-- which was collected while it ran (one last collection due); 2016 finished
-- long ago; 2017 runs but has no thread id.
INSERT INTO Users (id, name, level) VALUES (2016,'Jc Mod',3),(2017,'Jc Ann',3),(2018,'Jc Bob',3);
INSERT INTO Games (id, number, title, status, thread_id, parent_game_id, deadline_speed, lynch_time, auto_vt, posts_collected_at) VALUES
 (2006,2006,'Collect new','In Progress',92006,NULL,'Standard',SEC_TO_TIME(MOD(TIME_TO_SEC(CURTIME()) + 21600, 86400)),'lhlv',NULL),
 (2007,2007,'Collect recent','In Progress',92007,NULL,'Standard',SEC_TO_TIME(MOD(TIME_TO_SEC(CURTIME()) + 21600, 86400)),'No',NOW() - INTERVAL 3 MINUTE),
 (2008,2008,'Collect stale','In Progress',92008,NULL,'Standard',SEC_TO_TIME(MOD(TIME_TO_SEC(CURTIME()) + 21600, 86400)),'No',NOW() - INTERVAL 6 MINUTE),
 (2009,2009,'Collect fast','In Progress',92009,NULL,'Fast',NULL,'No',NOW() - INTERVAL 30 SECOND),
 (2010,2010,'Collect near','In Progress',92010,NULL,'Standard',SEC_TO_TIME(MOD(TIME_TO_SEC(CURTIME()) + 1200, 86400)),'No',NOW() - INTERVAL 1 MINUTE),
 (2011,2011,'Collect early','In Progress',92011,NULL,'Standard',SEC_TO_TIME(MOD(TIME_TO_SEC(CURTIME()) + 2400, 86400)),'No',NOW() - INTERVAL 1 MINUTE),
 (2012,2012,'Collect just after','In Progress',92012,NULL,'Standard',SEC_TO_TIME(MOD(TIME_TO_SEC(CURTIME()) + 86400 - 180, 86400)),'No',NOW() - INTERVAL 1 MINUTE),
 (2015,2015,'Collect ended','Finished',92015,NULL,'Standard',NULL,'No',NOW() - INTERVAL 10 MINUTE),
 (2016,2016,'Collect old','Finished',92016,NULL,'Standard',NULL,'No',NULL),
 (2017,2017,'Collect no thread','In Progress',NULL,NULL,'Standard',NULL,'No',NULL);
INSERT INTO Games (id, number, title, status, thread_id, parent_game_id, deadline_speed, lynch_time, auto_vt, posts_collected_at) VALUES
 (2013,NULL,'Collect side','Sub-Thread',92013,2006,'Standard',NULL,'No',NULL),
 (2014,NULL,'Collect old side','Sub-Thread',92014,2015,'Standard',NULL,'No',NULL);
INSERT INTO Moderators (user_id, game_id) VALUES (2016,2006);
INSERT INTO Seats (id, game_id) VALUES (200601,2006),(200602,2006);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (200601,2006,2017,1),(200602,2006,2018,1);
INSERT INTO Posts (article_id, game_id, user_id, time_stamp, text, num_edits) VALUES
 (200601,2006,2016,'2026-01-05 09:00:00','<b>[dawn]</b>',0);
-- Users 2019-2025, games 2018-2021: the BGG outbox (test/db/bgg-outbox.test.ts).
-- Game 2018 is in Sign-up with no player-list post yet, moderated by 2019 and
-- Cassandra (306, never written to), seats held by 2021 and 2020; 2019 runs,
-- its seat 201901 handed from 2022 to 2023, posts 201901 and 201905; 2020 was
-- canceled with a player-list post; 2021 is in Sign-up with a player-list
-- post and no moderator. 2024 has an account, 2025 is for password requests.
INSERT INTO Users (id, name, level) VALUES (2019,'Jb Mod',3),(2020,'Jb Zed',3),(2021,'Jb Amy',3),(2022,'Jb Old',3),(2023,'Jb New',3),
 (2024,'Jb Known',3),(2025,'Jb Spare',3);
INSERT INTO Games (id, number, title, status, thread_id, player_list_id, auto_vt, allow_nightfall, allow_nolynch) VALUES
 (2018,NULL,'Outbox signup','Sign-up',92018,NULL,'No','Yes','Yes'),
 (2019,2019,'Outbox running','In Progress',92019,NULL,'lhv','No','Yes'),
 (2020,NULL,'Outbox canceled','Canceled',92020,92020001,'No','Yes','Yes'),
 (2021,NULL,'Outbox listed','Sign-up',92021,92021001,'No','Yes','Yes');
INSERT INTO Moderators (user_id, game_id) VALUES (2019,2018),(306,2018),(2019,2019);
INSERT INTO Seats (id, game_id) VALUES (201801,2018),(201802,2018),(201901,2019),(202101,2021);
INSERT INTO Players (seat_id, game_id, user_id, holder_number, period, number) VALUES
 (201801,2018,2020,1,NULL,NULL),(201802,2018,2021,1,NULL,NULL),
 (201901,2019,2022,1,NULL,NULL),(201901,2019,2023,2,'Day',1),(202101,2021,2024,1,NULL,NULL);
INSERT INTO Posts (article_id, game_id, user_id, time_stamp, text, num_edits) VALUES
 (201901,2019,2019,'2026-01-05 09:00:00','<b>[dawn]</b>',0),(201905,2019,2023,'2026-01-05 10:00:00','hello',0);
-- Users 2026-2031, games 2022-2023: the vote scan across seat hand-overs
-- (test/db/votes-handover.test.ts). Two running vote-counter games at night
-- 0, moderated by 2026: in 2022, seats 202201-202203 held by 2027-2029 (2030
-- and 2031 step in later); in 2023, seats 202301-202304 held by 2027-2030
-- (2030 later steps into a second seat). The posts are added by the test.
INSERT INTO Users (id, name, level) VALUES (2026,'Jh Mod',3),(2027,'Jh Ann',3),(2028,'Jh Ben',3),(2029,'Jh Cal',3),(2030,'Jh Dan',3),(2031,'Jh Fay',3);
INSERT INTO Games (id, number, title, status, thread_id, auto_vt, phase, day) VALUES
 (2022,2022,'Handover votes','In Progress',92022,'lhv','night',0),
 (2023,2023,'Handover two seats','In Progress',92023,'lhv','night',0);
INSERT INTO Moderators (user_id, game_id) VALUES (2026,2022),(2026,2023);
INSERT INTO Seats (id, game_id) VALUES (202201,2022),(202202,2022),(202203,2022),(202301,2023),(202302,2023),(202303,2023),(202304,2023);
INSERT INTO Players (seat_id, game_id, user_id, holder_number, started_at) VALUES
 (202201,2022,2027,1,NULL),(202202,2022,2028,1,NULL),(202203,2022,2029,1,NULL),
 (202301,2023,2027,1,NULL),(202302,2023,2028,1,NULL),(202303,2023,2029,1,NULL),(202304,2023,2030,1,NULL);

-- Users 2032-2039, games 2024-2026: physics orders (test/db/physics-orders.test.ts).
-- Game 2024 In Progress, day 1, moves reset at dawn, moderated by 2032:
-- seats 202401-202404 held by 2033-2036 (202403 died at night 1), mod chats
-- 202401-202404; 2037 steps into 202404 in a test; 2038 has no seat; 2039 is
-- staff. World: Hall 202401, Garden 202402, Vault 202403; the Garden gate
-- 202401 joins Hall and Garden both ways; the Vault door 202402 leads from
-- the Hall to the Vault and needs a Vault key (template 202401). The items
-- and where the seats stand are set by the test. Game 2025 is in Sign-up
-- with 2033 in seat 202501; 2026 In Progress (2032's) for the jobs round.
INSERT INTO Users (id, name, level) VALUES (2032,'Po Mod',3),(2033,'Po Ann',3),(2034,'Po Ben',3),(2035,'Po Cal',3),
 (2036,'Po Dan',3),(2037,'Po Eve',3),(2038,'Po Out',3),(2039,'Po Staff',2);
INSERT INTO Games (id, number, title, status, thread_id, phase, day, phys_reset_moves) VALUES
 (2024,2024,'Physics orders','In Progress',92024,'day',1,'dawn'),
 (2025,NULL,'Physics sign-up','Sign-up',92025,'night',0,'none'),
 (2026,2026,'Physics rounds','In Progress',92026,'day',1,'none');
INSERT INTO Moderators (user_id, game_id) VALUES (2032,2024),(2032,2025),(2032,2026);
INSERT INTO Chat_rooms (id, game_id, name, created) VALUES
 (202401,2024,'Mod chat - Ann','2026-12-01 18:00:00'),(202402,2024,'Mod chat - Ben','2026-12-01 18:00:00'),
 (202403,2024,'Mod chat - Cal','2026-12-01 18:00:00'),(202404,2024,'Mod chat - Dan','2026-12-01 18:00:00'),
 (202601,2026,'Mod chat - Ann','2026-12-01 18:00:00');
INSERT INTO Seats (id, game_id, modchat_id, death_phase, death_day) VALUES
 (202401,2024,202401,NULL,NULL),(202402,2024,202402,NULL,NULL),(202403,2024,202403,'Night',1),(202404,2024,202404,'Alive',NULL),
 (202501,2025,NULL,NULL,NULL),(202601,2026,202601,NULL,NULL);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES
 (202401,2024,2033,1),(202402,2024,2034,1),(202403,2024,2035,1),(202404,2024,2036,1),(202501,2025,2033,1),(202601,2026,2033,1);
INSERT INTO Locations (id, game_id, name, description) VALUES
 (202401,2024,'Hall','A <i>long</i> hall'),(202402,2024,'Garden',NULL),(202403,2024,'Vault',NULL),(202601,2026,'Lobby',NULL);
INSERT INTO Item_templates (id, game_id, name, visibility, mobility) VALUES (202401,2024,'Vault key','conceal','mobile');
INSERT INTO Exits (id, game_id, name, travel_text, template_id) VALUES
 (202401,2024,'Garden gate','You walk through the gate.',NULL),(202402,2024,'Vault door','The door creaks open.',202401);
INSERT INTO Loc_exits (loc_from_id, loc_to_id, exit_id) VALUES (202401,202402,202401),(202402,202401,202401),(202401,202403,202402);

-- Users 2040-2042, games 2027-2032: the daily stale-game job
-- (test/db/daily-jobs.test.ts). Dates are set from the time the fixtures load.
-- 2027 dated, start 10 days ago, never warned (warn); moderated by 2040,
-- 2041 and Cassandra (never written to). 2028 dated, start 30 days ago,
-- warned 20 days ago (cancel). 2029 starts when full, full (one seat of one),
-- no full_since (fill). 2030 In Progress with a warning (forget). 2031 starts
-- in a month, warned 20 days ago (forget: not stale when its 14 days ran
-- out). 2032 starts in a month, warned 3 days ago (kept: warnings stick).
-- 2033 (2040's, warned 2 days ago): game_set_dates clears the warning
-- (test/db/game_set_dates.test.ts).
INSERT INTO Users (id, name, level) VALUES (2040,'Ds Mod',3),(2041,'ds mod b',3),(2042,'Ds Player',3);
INSERT INTO Games (id, title, status, thread_id, swf, start_date, max_players, full_since, stale_notice_at, player_list_id) VALUES
 (2027,'Stale to warn','Sign-up',92027,'No',NOW() - INTERVAL 10 DAY,10,NULL,NULL,NULL),
 (2028,'Stale to cancel','Sign-up',92028,'No',NOW() - INTERVAL 30 DAY,10,NULL,NOW() - INTERVAL 20 DAY,920281),
 (2029,'Full no since','Sign-up',92029,'Yes',NOW() - INTERVAL 5 DAY,1,NULL,NULL,NULL),
 (2030,'Started after warning','In Progress',92030,'No',NOW() - INTERVAL 10 DAY,10,NULL,NOW() - INTERVAL 5 DAY,NULL),
 (2031,'Fixed after warning','Sign-up',92031,'No',NOW() + INTERVAL 30 DAY,10,NULL,NOW() - INTERVAL 20 DAY,NULL),
 (2032,'Warned recently','Sign-up',92032,'No',NOW() + INTERVAL 30 DAY,10,NULL,NOW() - INTERVAL 3 DAY,NULL),
 (2033,'Dates and warning','Sign-up',92033,'No','2026-11-01 18:00:00',10,NULL,NOW() - INTERVAL 2 DAY,NULL);
INSERT INTO Moderators (user_id, game_id) VALUES (2040,2027),(2041,2027),(306,2027),(2040,2028),(2040,2029),(2040,2030),(2040,2031),(2040,2032),(2040,2033);
INSERT INTO Seats (id, game_id) VALUES (202901,2029);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (202901,2029,2042,1);

-- Users 2043-2053, game 2034: Web Push (test/db/push.test.ts). Game 2034 In
-- Progress, day 2, moderated by 2043; room 203401 has places for seats
-- 203401 (2044), 203402 (first 2045, now 2046), 203403 (2047, hidden),
-- 203404 (2048, closed yesterday) and the person 2050 (blocked). 2049 holds
-- seat 203405 with no place; 2052 holds 203406, dead. 2051 and 2053 have no
-- seat (a device changing hands; a block).
INSERT INTO Users (id, name, level) VALUES (2043,'Pu Mod',3),(2044,'Pu Ann',3),(2045,'Pu Ben',3),(2046,'Pu Cal',3),
 (2047,'Pu Dan',3),(2048,'Pu Eve',3),(2049,'Pu Out',3),(2050,'Pu Blocked',0),(2051,'Pu Mover',3),(2052,'Pu Dead',3),(2053,'Pu Gone',3);
INSERT INTO Games (id, number, title, status, thread_id, phase, day, lynch_time, na_deadline) VALUES
 (2034,2034,'Push game','In Progress',92034,'day',2,'18:00:00','09:00:00');
INSERT INTO Moderators (user_id, game_id) VALUES (2043,2034);
INSERT INTO Seats (id, game_id, death_phase, death_day) VALUES
 (203401,2034,NULL,NULL),(203402,2034,NULL,NULL),(203403,2034,NULL,NULL),(203404,2034,'Alive',NULL),(203405,2034,NULL,NULL),(203406,2034,'Day',1);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES
 (203401,2034,2044,1),(203402,2034,2045,1),(203402,2034,2046,2),(203403,2034,2047,1),(203404,2034,2048,1),(203405,2034,2049,1),(203406,2034,2052,1);
INSERT INTO Chat_rooms (id, game_id, name, created) VALUES (203401,2034,'Pu secret room','2026-12-01 18:00:00');
INSERT INTO Chat_users (room_id, seat_id, user_id, alias, open, close) VALUES
 (203401,203401,NULL,NULL,NOW() - INTERVAL 2 DAY,NULL),
 (203401,203402,NULL,NULL,NOW() - INTERVAL 2 DAY,NULL),
 (203401,203403,NULL,'<!-- invis -->',NOW() - INTERVAL 2 DAY,NULL),
 (203401,203404,NULL,NULL,NOW() - INTERVAL 2 DAY,NOW() - INTERVAL 1 DAY),
 (203401,NULL,2050,NULL,NOW() - INTERVAL 2 DAY,NULL);

-- Users 4001-4004, game 4000: the mobile app's server additions (phase 8;
-- test/db/api-mobile.test.ts). Game 4000 In Progress, day 2, by votee
-- (lhlv), moderated by 4003 (Mb Mod). Seats 400001 (Mb Ann, with an
-- avatar), 400002 (Mb Bea), 400003 (Mb Cal).
--   Room 400001 'Mb window': Ann and Bea; Bea's place closed a day ago.
--     400101 (Ann, 2 days ago, inside Bea's window), 400102 (Ann, an hour ago).
--   Room 400002 'Mb hidden': Ann, Bea and the moderator. 400201 (Bea, 3
--     hours ago), 400202 (Ann, an hour ago, hidden by the moderator).
--   Room 400003 'Mb alias': Ann as "Moonlit", Bea. 400301 (Ann, an hour
--     ago), 400302 (Bea's reply in its thread, a minute ago).
--   Room 400004 'Mb empty': Ann only, no messages.
--   Day 2 tally: Ann and Cal vote Bea, Bea votes Ann.
INSERT INTO Users (id, name, level) VALUES (4001,'Mb Ann',3),(4002,'Mb Bea',3),(4003,'Mb Mod',3),(4004,'Mb Cal',3);
INSERT INTO Bio (user_id, avatar) VALUES (4001,'4001-7001.webp');
INSERT INTO Games (id, number, title, status, thread_id, phase, day, auto_vt) VALUES
 (4000,4000,'Mobile game','In Progress',94000,'day',2,'lhlv');
INSERT INTO Moderators (user_id, game_id) VALUES (4003,4000);
INSERT INTO Seats (id, game_id) VALUES (400001,4000),(400002,4000),(400003,4000);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (400001,4000,4001,1),(400002,4000,4002,1),(400003,4000,4004,1);
INSERT INTO Chat_rooms (id, game_id, name, created) VALUES
 (400001,4000,'Mb window','2026-12-01 18:00:00'),(400002,4000,'Mb hidden','2026-12-01 18:00:00'),
 (400003,4000,'Mb alias','2026-12-01 18:00:00'),(400004,4000,'Mb empty','2026-12-01 18:00:00');
INSERT INTO Chat_users (room_id, seat_id, user_id, alias, color, open, close) VALUES
 (400001,400001,NULL,NULL,'#aa0000',NOW() - INTERVAL 3 DAY,NULL),
 (400001,400002,NULL,NULL,'#00aa00',NOW() - INTERVAL 3 DAY,NOW() - INTERVAL 1 DAY),
 (400002,400001,NULL,NULL,'#aa0000',NOW() - INTERVAL 3 DAY,NULL),
 (400002,400002,NULL,NULL,'#00aa00',NOW() - INTERVAL 3 DAY,NULL),
 (400002,NULL,4003,NULL,'#0000aa',NOW() - INTERVAL 3 DAY,NULL),
 (400003,400001,NULL,'Moonlit','#aa0000',NOW() - INTERVAL 3 DAY,NULL),
 (400003,400002,NULL,NULL,'#00aa00',NOW() - INTERVAL 3 DAY,NULL),
 (400004,400001,NULL,NULL,'#aa0000',NOW() - INTERVAL 3 DAY,NULL);
INSERT INTO Chat_messages (id, room_id, user_id, seat_id, message, post_time, thread_root_id, hidden_by, hidden_at) VALUES
 (400101,400001,4001,400001,'before it closed',NOW() - INTERVAL 2 DAY,NULL,NULL,NULL),
 (400102,400001,4001,400001,'after it closed',NOW() - INTERVAL 1 HOUR,NULL,NULL,NULL),
 (400201,400002,4002,400002,'plain words',NOW() - INTERVAL 3 HOUR,NULL,NULL,NULL),
 (400202,400002,4001,400001,'secret words',NOW() - INTERVAL 1 HOUR,NULL,4003,NOW() - INTERVAL 30 MINUTE),
 (400301,400003,4001,400001,'under the moon',NOW() - INTERVAL 1 HOUR,NULL,NULL,NULL),
 (400302,400003,4002,400002,'a reply',NOW() - INTERVAL 1 MINUTE,400301,NULL,NULL);
INSERT INTO Tally (game_id, day, voter, votee, vote_article, vote_count) VALUES
 (4000,2,4001,4002,940001,1),(4000,2,4004,4002,940002,2),(4000,2,4002,4001,940003,3);

-- Automod templates (docs/rebuild/automod-plan.md; test/db/api-automod.test.ts).
-- Users 3000 AmOwner, 3001 AmOther, 3002 AmStaff (level 2), 3003 AmAdmin
-- (level 1). The catalog's Cassandra roles (Roles 3-27; 1 and 2 are
-- above). Templates, roles 3000-3099:
--   3000 AmOwner's, Edit, ready (5 players: a werewolf, a seer, 3 villagers;
--        roles 3000-3004), no games;
--   3001 AmOwner's, Active, roles 3010-3014; game 3000 (In Progress) uses it,
--        seat 300001 holds role 3010;
--   3002 AmOther's, Test, roles 3020-3024; game 3001 (Finished, Good won),
--        seat 300101 holds role 3020;
--   3003 AmOther's, Edit, not ready (sets add up to 4 of 5), no roles.
INSERT INTO Users (id, name, level) VALUES (3000,'AmOwner',3),(3001,'AmOther',3),(3002,'AmStaff',2),(3003,'AmAdmin',1);
INSERT IGNORE INTO Roles (id, type) VALUES (3,'Seer'),(4,'Villager'),(5,'Hunter'),(6,'Bodyguard'),(7,'Priest'),(8,'Sorcerer'),(10,'Mason'),
 (13,'Vigilante'),(14,'Witch'),(15,'Traitor'),(21,'Wolf Cub'),(22,'Cultist'),(23,'Martyr'),(24,'Aux Seer'),(25,'White Hat'),
 (26,'Random Role Seer'),(27,'Latent Seer');
INSERT INTO AM_template (id, owner_id, name, description, ruleset, num_players, num_player_sets, role_reveal, random_n0, priest_type, mode) VALUES
 (3000,3000,'Am Basic','<p>Five players.</p>','[b]Rules[/b] {{dusk}}',5,'5','yes','no','none','Edit'),
 (3001,3000,'Am Live','','Rules',5,'5','yes','no','none','Active'),
 (3002,3001,'Am Trial','','Rules',5,'4,1','no','yes','none','Test'),
 (3003,3001,'Am Draft','','',5,'4','yes','yes','none','Edit');
INSERT INTO AM_roles (id, template_id, role_id, side, game_action, action_desc, group_name, n0_view_kind, view_hits_all, view_show,
                      reveal_kind, parity, require_role) VALUES
 (3000,3000,2,'Evil','alive','Kill','Wolves','none',0,NULL,'role',1,1),
 (3001,3000,3,'Good','alive','View',NULL,'none',0,'role','both',0,1),
 (3002,3000,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1),
 (3003,3000,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1),
 (3004,3000,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1),
 (3010,3001,2,'Evil','alive','Kill','Wolves','none',0,NULL,'role',1,1),
 (3011,3001,3,'Good','alive','View',NULL,'none',0,'role','both',0,1),
 (3012,3001,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1),
 (3013,3001,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1),
 (3014,3001,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1),
 (3020,3002,2,'Evil','alive','Kill','Wolves','none',0,NULL,'role',1,1),
 (3021,3002,3,'Good','alive','View',NULL,'random',0,'role','both',0,2),
 (3022,3002,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1),
 (3023,3002,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1),
 (3024,3002,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1);
INSERT INTO AM_role_lists (am_role_id, list, role_id) VALUES
 (3001,'view_hits',2),(3011,'view_hits',2),(3021,'view_hits',2),(3021,'n0_view_exclude',3),(3021,'n0_knows',10);
INSERT INTO Games (id, title, status, thread_id, automod_id, automod_state, winner) VALUES
 (3000,'Am running','In Progress',93000,3001,'day',''),
 (3001,'Am done','Finished',93001,3002,'finished','Good');
INSERT INTO Seats (id, game_id, automod_role_id) VALUES (300001,3000,3010),(300101,3001,3020);
-- The engine (step 8; test/db/automod-engine.test.ts). Template 3004
-- AmOwner's, Active, 5 players (a werewolf, a seer, 3 villagers; roles
-- 3040-3044). Users 3010-3014 (Amalpha … Amecho) sign up for game 3002, in
-- Sign-up, full, with Cassandra (306) as its moderator; it is played through
-- to its end. Users 3015-3017: game 3003, in Sign-up: one seat asked to
-- confirm two days ago (taken off), one that signed up eight days ago
-- (asked), one new. Game 3004: in Sign-up, made eight days ago, no one
-- signed up (canceled). Seats 300201-300205, 300301-300303.
INSERT INTO AM_template (id, owner_id, name, description, ruleset, num_players, num_player_sets, role_reveal, random_n0, priest_type, mode) VALUES
 (3004,3000,'Am Engine','','Rules',5,'5','yes','no','none','Active');
INSERT INTO AM_roles (id, template_id, role_id, side, game_action, action_desc, group_name, n0_view_kind, view_hits_all, view_show,
                      reveal_kind, parity, require_role) VALUES
 (3040,3004,2,'Evil','alive','Kill','Wolves','none',0,NULL,'role',1,1),
 (3041,3004,3,'Good','alive','View',NULL,'user_choice',0,'role','role',0,1),
 (3042,3004,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1),
 (3043,3004,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1),
 (3044,3004,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1);
INSERT INTO AM_role_lists (am_role_id, list, role_id) VALUES (3041,'view_hits',2);
INSERT INTO Users (id, name, level) VALUES (3010,'Amalpha',3),(3011,'Ambravo',3),(3012,'Amcharlie',3),(3013,'Amdelta',3),(3014,'Amecho',3),
 (3015,'Amfoxtrot',3),(3016,'Amgolf',3),(3017,'Amhotel',3);
INSERT INTO Games (id, title, status, thread_id, automod_id, automod_state, max_players, auto_vt, deadline_speed, lynch_time, na_deadline,
                   automod_weekend, automod_timestamp, start_date) VALUES
 (3002,'Am engine game','Sign-up',93002,3004,'signup',5,'lhlv','Standard','17:01:00','09:01:00',1,NOW(),NULL),
 (3003,'Am signup game','Sign-up',93003,3004,'signup',5,'lhlv','Standard','17:01:00','09:01:00',1,NOW(),NULL),
 (3004,'Am empty game','Sign-up',93004,3004,'signup',5,'lhlv','Standard','17:01:00','09:01:00',1,NOW() - INTERVAL 8 DAY,NULL);
INSERT INTO Moderators (user_id, game_id) VALUES (306,3002),(306,3003),(306,3004);
INSERT INTO Seats (id, game_id, signup_checked_at, need_to_confirm) VALUES
 (300201,3002,NOW(),NULL),(300202,3002,NOW(),NULL),(300203,3002,NOW(),NULL),(300204,3002,NOW(),NULL),(300205,3002,NOW(),NULL),
 (300301,3003,NOW() - INTERVAL 2 DAY,1),(300302,3003,NOW() - INTERVAL 8 DAY,NULL),(300303,3003,NOW(),NULL);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES
 (300201,3002,3010,1),(300202,3002,3011,1),(300203,3002,3012,1),(300204,3002,3013,1),(300205,3002,3014,1),
 (300301,3003,3015,1),(300302,3003,3016,1),(300303,3003,3017,1);
-- Starting automod games (step 9; test/db/api-automod-games.test.ts).
-- Templates 3005 AmOwner's, Active, and 3006 AmOther's, Test: 5 players
-- each (a werewolf, a seer, 3 villagers; roles 3050-3054, 3060-3064), with
-- a rule set that uses every placeholder. The test deletes the games it
-- makes.
INSERT INTO AM_template (id, owner_id, name, description, ruleset, num_players, num_player_sets, role_reveal, random_n0, priest_type, mode) VALUES
 (3005,3000,'Am Start','<p>Start me.</p>','Dusk is {{dusk}}. Dawn is {{dawn}}. Ties: {{tiebreaker}}.',5,'5','yes','no','none','Active'),
 (3006,3001,'Am Start Test','','Rules {{dusk}}',5,'5','yes','no','none','Test');
INSERT INTO AM_roles (id, template_id, role_id, side, game_action, action_desc, group_name, n0_view_kind, view_hits_all, view_show,
                      reveal_kind, parity, require_role) VALUES
 (3050,3005,2,'Evil','alive','Kill','Wolves','none',0,NULL,'role',1,1),
 (3051,3005,3,'Good','alive','View',NULL,'user_choice',0,'role','role',0,1),
 (3052,3005,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1),
 (3053,3005,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1),
 (3054,3005,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1),
 (3060,3006,2,'Evil','alive','Kill','Wolves','none',0,NULL,'role',1,1),
 (3061,3006,3,'Good','alive','View',NULL,'user_choice',0,'role','role',0,1),
 (3062,3006,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1),
 (3063,3006,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1),
 (3064,3006,4,'Good','none',NULL,NULL,'none',0,NULL,'role',0,1);
INSERT INTO AM_role_lists (am_role_id, list, role_id) VALUES (3051,'view_hits',2),(3061,'view_hits',2);

-- ---------------------------------------------------------------------------
-- Writing to BGG as yourself (Todd, 2026-12-27; test/db/api-bgg-send.test.ts):
-- the "I signed up" reply and a moderator's GeekMail to the players.
--   Users 1150 GmMod and 1151 GmCoMod moderate games 750-753 (Cassandra 306
--   moderates 750 too, and never gets mail); 1152 GmA; 1153 GmB; 1154 GmRep
--   (replaced in 750); 1155 GmC (GmRep's replacement); 1156 GmTwo (two seats
--   in 750: one dead, one alive); 1157 GmOut; 1158 GmAdmin (level 1).
--   Game 750 In Progress: 75001 GmA alive, 75002 GmB dead, 75003 GmRep then
--   GmC, alive, 75004 GmTwo dead, 75005 GmTwo alive. 751 Sign-up (thread
--   1751): 75101 GmA. 752 Sign-up with no thread yet: 75201 GmA. 753
--   Canceled: 75301 GmA.
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (1150,'GmMod',3),(1151,'GmCoMod',3),(1152,'GmA',3),(1153,'GmB',3),(1154,'GmRep',3),
 (1155,'GmC',3),(1156,'GmTwo',3),(1157,'GmOut',3),(1158,'GmAdmin',1);
INSERT INTO Games (id, number, title, status, winner, thread_id, deadline_speed, start_date, phase, day) VALUES
 (750,9750,'Gm running','In Progress','',1750,'Standard','2026-12-01 18:00:00','day',2),
 (751,NULL,'Gm signup','Sign-up','',1751,'Standard','2027-03-01 18:00:00','night',0),
 (752,NULL,'Gm no thread','Sign-up','',NULL,'Standard','2027-03-01 18:00:00','night',0),
 (753,NULL,'Gm canceled','Canceled','',1753,'Standard','2027-03-01 18:00:00','night',0);
INSERT INTO Moderators (user_id, game_id) VALUES (1150,750),(1151,750),(306,750),(1150,751),(1151,751),(1150,752),(1150,753);
INSERT INTO Seats (id, game_id, role_id, alias_color, death_phase, death_day) VALUES
 (75001,750,1,'#000000',NULL,NULL),(75002,750,1,'#000000','Night',1),(75003,750,1,'#000000','Alive',NULL),
 (75004,750,1,'#000000','Day',1),(75005,750,1,'#000000','',NULL),
 (75101,751,1,'#000000',NULL,NULL),(75201,752,1,'#000000',NULL,NULL),(75301,753,1,'#000000',NULL,NULL);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (75001,750,1152,1),(75002,750,1153,1),(75003,750,1154,1),
 (75003,750,1155,2),(75004,750,1156,1),(75005,750,1156,1),(75101,751,1152,1),(75201,752,1152,1),(75301,753,1152,1);

-- ---------------------------------------------------------------------------
-- Guests (issue #68; test/db/api-guests.test.ts): people the moderators let
-- into chat rooms without a seat.
--   Users 1160 GuMod (moderates 760 and 761), 1161 GuA, 1162 GuB, 1163
--   GuMentor (posted twice in 760's thread; has a BGG avatar, so a removed
--   alias that leaked would show it), 1164 GuOther, 1165 GuOut.
--   Game 760 In Progress: 76001 GuA, 76002 GuB. Rooms: 7600 "GuA mod chat"
--   (GuA's seat and GuMod), 7601 "Wolves" (GuB's seat and GuMod).
--   Game 761 Sign-up: 76101 GuA.
-- ---------------------------------------------------------------------------
INSERT INTO Users (id, name, level) VALUES (1160,'GuMod',3),(1161,'GuA',3),(1162,'GuB',3),(1163,'GuMentor',3),(1164,'GuOther',3),
 (1165,'GuOut',3);
INSERT INTO Bio (user_id, avatar) VALUES (1163,'1163-7600.webp');
INSERT INTO Games (id, number, title, status, winner, thread_id, deadline_speed, start_date, phase, day) VALUES
 (760,9760,'Gu running','In Progress','',1760,'Standard','2026-12-01 18:00:00','day',2),
 (761,NULL,'Gu signup','Sign-up','',1761,'Standard','2027-03-01 18:00:00','night',0);
INSERT INTO Moderators (user_id, game_id) VALUES (1160,760),(1160,761);
INSERT INTO Seats (id, game_id, role_id, alias_color, death_phase, death_day) VALUES
 (76001,760,1,'#000000',NULL,NULL),(76002,760,1,'#000000',NULL,NULL),(76101,761,1,'#000000',NULL,NULL);
INSERT INTO Players (seat_id, game_id, user_id, holder_number) VALUES (76001,760,1161,1),(76002,760,1162,1),(76101,761,1161,1);
INSERT INTO Chat_rooms (id, game_id, name) VALUES (7600,760,'GuA mod chat'),(7601,760,'Wolves');
INSERT INTO Chat_users (room_id, seat_id, user_id, color, open) VALUES
 (7600,76001,NULL,'#000000','2026-12-01 18:00:00'),(7600,NULL,1160,'#000000','2026-12-01 18:00:00'),
 (7601,76002,NULL,'#000000','2026-12-01 18:00:00'),(7601,NULL,1160,'#000000','2026-12-01 18:00:00');
INSERT INTO Posts (article_id, game_id, user_id, time_stamp, text) VALUES
 (7600001,760,1163,'2026-12-02 10:00:00','good luck, GuA'),(7600002,760,1163,'2026-12-02 11:00:00','watching');
