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
-- Users 306 (Cassandra), 970-979, games 520-523, rooms 620-629: the chat rules (test/db/chat.test.ts).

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
INSERT INTO Chat_users (room_id, user_id) VALUES (100,3),(101,3);
INSERT INTO Chat_messages (id, room_id, user_id, message) VALUES (1001,100,2,'hi'),(1002,101,3,'yo');
-- The new chat's rows too (rebuild migration 21): a thread reply, a quote,
-- an earlier version, a reaction, a mention and read pointers.
INSERT INTO Chat_messages (id, room_id, user_id, message, thread_root_id, reply_to_id) VALUES
 (1003,100,3,'in a thread',1001,NULL),(1004,100,2,'quoting',NULL,1001);
INSERT INTO Chat_thread_reads (user_id, root_id, room_id, last_read_id) VALUES (3,1001,100,1003);
INSERT INTO Chat_message_edits (message_id, message) VALUES (1001,'hello');
INSERT INTO Chat_reactions (message_id, user_id, emoji) VALUES (1001,3,'👍');
INSERT INTO Chat_mentions (message_id, user_id) VALUES (1004,3);
UPDATE Chat_users SET last_read_id = 1004 WHERE room_id = 100 AND user_id = 3;
INSERT INTO Item_templates (id, game_id, name, room_id) VALUES (260,10,'Key',101);
INSERT INTO Locations (id, game_id, name, room_id, subgame_id) VALUES (200,10,'Hall',100,NULL),(201,10,'Cellar',NULL,NULL),(210,20,'Gate',NULL,11),(300,30,'Trap room',NULL,NULL);
INSERT INTO Exits (id, game_id, name, template_id) VALUES (250,10,'Stairs',260);
INSERT INTO Loc_exits (loc_from_id, loc_to_id, exit_id) VALUES (200,201,250);
INSERT INTO Items (id, template_id, game_id, name, room_id) VALUES (270,260,10,'Key 1',100);
INSERT INTO Players (user_id, game_id, modchat_id, loc_id) VALUES (3,10,100,200),(6,10,NULL,NULL),(6,20,NULL,300),(3,40,NULL,NULL);
INSERT INTO Replacements (user_id, game_id, replace_id) VALUES (6,10,4);
INSERT INTO Item_orders (user_id, game_id, item_id, target_id, target_type) VALUES (3,10,270,201,'loc');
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
INSERT INTO Post_collect_slots (minute, game_id) VALUES (5,11);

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
INSERT INTO Players (user_id, game_id) VALUES (3,121),(6,121),(3,122),(6,122),(3,123),(6,123),(3,125),(3,128),(3,130),(3,105);
-- game_stale_reason's edges: exactly 3, 30 and 365 days are not stale yet.
INSERT INTO Games (id, title, status, thread_id, deadline_speed, swf, start_date, max_players, automod_id, full_since) VALUES
 (200,'S date 3 days','Sign-up',2200,'Standard','No',NOW() - INTERVAL 3 DAY,10,NULL,NULL),
 (201,'W full 30 days','Sign-up',2201,'Standard','Yes',NOW() - INTERVAL 40 DAY,1,NULL,NOW() - INTERVAL 30 DAY),
 (202,'W open 365 days','Sign-up',2202,'Standard','Yes',NOW() - INTERVAL 365 DAY,6,NULL,NULL);
INSERT INTO Moderators (user_id, game_id) VALUES (2,200),(2,201),(2,202);
INSERT INTO Players (user_id, game_id) VALUES (3,201);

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
INSERT INTO Players (user_id, game_id) VALUES
 (954,500),(955,500),(954,501),(955,501),(954,502),(955,502),(954,503),(955,503);
-- 955 was replaced by 956, and 956 later by 957 (both rows name the original seat, 955).
INSERT INTO Replacements (user_id, game_id, replace_id) VALUES
 (955,500,956),(955,501,956),(955,502,956),(955,503,956);
INSERT INTO Replacements (user_id, game_id, replace_id) VALUES
 (955,500,957),(955,501,957),(955,502,957),(955,503,957);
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
INSERT INTO Players (user_id, game_id) VALUES (954,219);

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
INSERT INTO Bio (user_id, avatar) VALUES (306,'306_cassandra.png'),(972,'972_avatar.png'),(973,'973_avatar.png'),(974,'974_avatar.png');
INSERT INTO Games (id, title, status, thread_id, parent_game_id, deadline_speed, swf, start_date, max_players) VALUES
 (520,'Chat running','In Progress',1520,NULL,'Standard','No','2026-01-01 00:00:00',10),
 (521,'Chat signup','Sign-up',1521,NULL,'Standard','No',NOW() + INTERVAL 5 DAY,10),
 (522,'Chat finished','Finished',1522,NULL,'Standard','No','2025-12-01 00:00:00',10),
 (523,'Chat sub','Sub-Thread',1523,520,'Standard','No',NULL,NULL);
INSERT INTO Moderators (user_id, game_id) VALUES (970,520),(970,521),(970,522),(979,523);
INSERT INTO Players (user_id, game_id) VALUES
 (972,520),(973,520),(974,520),(975,520),(976,520),(977,520),(972,521),(972,522);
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
INSERT INTO Chat_users (room_id, user_id, alias, color, `lock`, max_post, remaining_post, open, close, last_view) VALUES
 (620,970,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (620,972,NULL,'#112233','Off',NULL,NULL,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (620,973,'Raven','#445566','Off',NULL,NULL,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (620,974,'<!-- invis -->','#778899','Off',NULL,NULL,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (620,975,NULL,'#000000','On',NULL,NULL,'2026-01-01 00:00:00','2026-01-03 00:00:00','2026-01-01 00:00:00'),
 (620,976,NULL,'#000000','Off',NULL,NULL,'2026-01-02 00:00:00','2026-01-05 12:00:00','2026-01-01 00:00:00'),
 (620,977,'Twin','#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (621,970,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (621,972,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (622,970,NULL,'#000000','Off',1,1,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (622,972,NULL,'#000000','On',NULL,NULL,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (623,970,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (623,972,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (623,973,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (624,973,NULL,'#000000','Off',3,3,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (625,972,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (626,970,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (626,972,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00'),
 (627,972,NULL,'#000000','Off',NULL,NULL,'2025-12-02 00:00:00',NULL,'2025-12-02 00:00:00'),
 (628,972,NULL,'#000000','Off',NULL,NULL,'2026-01-01 00:00:00',NULL,'2026-01-01 00:00:00');
-- A second member under the alias 'Twin' (old games could have two).
INSERT INTO Users (id, name, level) VALUES (971,'ChatTwinB',3);
INSERT INTO Players (user_id, game_id) VALUES (971,520);
INSERT INTO Chat_users (room_id, user_id, alias, color, open, last_view) VALUES (620,971,'Twin','#000000','2026-01-01 00:00:00','2026-01-01 00:00:00');
INSERT INTO Chat_messages (id, room_id, user_id, message, post_time) VALUES
 (6201,620,972,'first, at the open second','2026-01-01 00:00:00'),
 (6202,620,973,'from Raven, at 976''s open second','2026-01-02 00:00:00'),
 (6203,620,974,'from the hidden member','2026-01-03 00:00:00'),
 (6204,620,306,'a notice from Cassandra','2026-01-04 00:00:00'),
 (6205,620,970,'the moderator, at 976''s close second','2026-01-05 12:00:00'),
 (6206,620,972,'after 976''s window closed','2026-01-05 12:00:01'),
 (6271,627,972,'before 972''s window','2025-12-01 12:00:00'),
 (6272,627,972,'inside 972''s window','2025-12-02 12:00:00'),
 (6273,627,970,'later','2025-12-04 12:00:00');
-- Read pointers (rebuild migration 21): 972 has read to 6203 in Town (3
-- unread); 970 has read everything; 973 and 976 nothing yet.
UPDATE Chat_users SET last_read_id = 6203 WHERE room_id = 620 AND user_id = 972;
UPDATE Chat_users SET last_read_id = 6206 WHERE room_id = 620 AND user_id = 970;
-- Room 629, Threads: 6291 starts a thread with replies 6292 and 6293; 6294 is
-- in the main flow. 972 is in the thread and has read the room to 6291 and
-- the thread to 6292.
INSERT INTO Chat_rooms (id, game_id, name, created) VALUES (629,520,'Threads','2026-01-01 00:00:00');
INSERT INTO Chat_users (room_id, user_id, open, last_view) VALUES
 (629,970,'2026-01-01 00:00:00','2026-01-01 00:00:00'),(629,972,'2026-01-01 00:00:00','2026-01-01 00:00:00'),
 (629,973,'2026-01-01 00:00:00','2026-01-01 00:00:00');
INSERT INTO Chat_messages (id, room_id, user_id, message, post_time, thread_root_id) VALUES
 (6291,629,972,'a thread starts','2026-01-02 00:00:00',NULL),
 (6292,629,973,'first reply','2026-01-02 01:00:00',6291),
 (6293,629,970,'second reply','2026-01-02 02:00:00',6291),
 (6294,629,973,'back in the main flow','2026-01-02 03:00:00',NULL);
UPDATE Chat_users SET last_read_id = 6291 WHERE room_id = 629 AND user_id = 972;
INSERT INTO Chat_thread_reads (user_id, root_id, room_id, last_read_id) VALUES (972,6291,629,6292);
