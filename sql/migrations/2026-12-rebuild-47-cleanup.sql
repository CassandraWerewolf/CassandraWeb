-- Rebuild migration 47: the cleanup at cutover (docs/rebuild/cutover.md, step
-- B5, item 4). Drops what only the earlier migrations' rollback files or the
-- old site used. There is no rollback to the old site (Todd, 2026-12-25), so
-- these have no use after go-live; the pre-cutover snapshot (cutover step B4)
-- keeps them. The list is the one Todd approved on 2026-12-25.
--
-- What goes (row counts from the dev VM's copy of the production data,
-- 2026-12-25; about 32 MB in all):
--   1. The 12 tables migrations 21 to 39 kept for their rollbacks:
--      Rebuild21_chat_users (206,876), Rebuild21_replacements (3,261; the old
--      Replacements table, with its trigger Replacements_ai and its 3 foreign
--      keys), Rebuild25_names (24), Rebuild25_deleted_users (2),
--      Rebuild25_moderators (3), Rebuild25_chat_users (98), Rebuild33_colors
--      (2,701), Rebuild33_room_monitor (49), Rebuild36_items (13,391),
--      Rebuild37_item_orders (2,267), Rebuild39_am_roles and Rebuild39_games
--      (migration 39's originals, "drop them at cutover"; added 2026-12-27,
--      found by the rehearsal).
--   2. The 36 repair logs of migrations 02 to 15 (Rebuild_text_repairs,
--      Rebuild_zero_dates, Rebuild_gone_* and the rest, listed below).
--   3. Stats (39 rows): the old Fun Statistics' stored SQL, not read since
--      rebuild migration 28 (Stat_results and the stat_<id> procedures).
--   4. Chat_users.secret (set on 6,354 of 202,881 places; the old copy mode,
--      not used since migration 21) and Chat_users.last_view (the old read
--      time; read pointers are in Chat_reads since migration 21).
--
-- What changes with it: the trigger Moderators_ai stops writing last_view
-- (recreated here, still as cassy_owner, as migration 45 left it). The
-- procedures chat_setup_place_insert and physics_room_open stop writing it in
-- their files under sql/procedures; on a database that already has them, load
-- the procedures again right after this (`cassy-deploy`, or
-- `npm run db:procedures`), or adding a seat to a room fails. At cutover the
-- procedures come after this anyway (step B6).
--
-- No rollback file: there is no rollback to the old site. In an emergency,
-- restore the B4 snapshot (cutover.md, "Emergency only").
--
-- For a migrated database only (the Rebuild* tables exist only there); a new
-- database gets the same result from sql/werewolf_schema.sql and
-- sql/werewolf_routines.sql. Run as root, after rebuild migration 46 (cutover
-- step B5). Running it again changes nothing. After it, migration 45 must not
-- be run again (it would put back the old Moderators_ai and fail on
-- Replacements_ai's missing table).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
-- The SQL mode the trigger keeps (rebuild migration 08).
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

-- 1. Moderators_ai without last_view: the trigger first, so no moderator added
--    between the two steps could hit a missing column. Otherwise unchanged.
DELIMITER //
CREATE OR REPLACE DEFINER=`cassy_owner`@`localhost` TRIGGER `Moderators_ai` AFTER INSERT ON `Moderators` FOR EACH ROW
BEGIN
  -- Off while this session has SET @skip_triggers = 1 (migrations).
  IF @skip_triggers IS NULL THEN
Begin
	DECLARE l_room_id INT(5);
	DECLARE l_open DATETIME;
	DECLARE done BOOL DEFAULT FALSE;
	DECLARE cur_1 CURSOR FOR SELECT r.id, COALESCE(r.created, g.start_date, NOW()) from Chat_rooms r JOIN Games g ON g.id = r.game_id where r.game_id = new.game_id AND r.id NOT IN (SELECT cr.id FROM Chat_rooms cr, Chat_users cu WHERE cr.game_id = new.game_id AND cu.room_id = cr.id AND cu.user_id = new.user_id);
	DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = TRUE;
	open cur_1;
	my_loop: LOOP
		FETCH cur_1 INTO l_room_id, l_open;
		IF done THEN
			CLOSE cur_1;
			LEAVE my_loop;
		END IF;
		INSERT INTO Chat_users(user_id,room_id,open) VALUES(new.user_id,l_room_id,l_open);
	END LOOP;
END;
  END IF;
END //
DELIMITER ;

-- 2. The two unused Chat_users columns.
ALTER TABLE `Chat_users`
  DROP COLUMN IF EXISTS `secret`,
  DROP COLUMN IF EXISTS `last_view`;

-- 3. The tables migrations 21 to 39 kept for their rollbacks. Dropping
--    Rebuild21_replacements drops its trigger and foreign keys with it.
DROP TABLE IF EXISTS
  `Rebuild21_chat_users`, `Rebuild21_replacements`,
  `Rebuild25_names`, `Rebuild25_deleted_users`, `Rebuild25_moderators`, `Rebuild25_chat_users`,
  `Rebuild33_colors`, `Rebuild33_room_monitor`,
  `Rebuild36_items`, `Rebuild37_item_orders`,
  `Rebuild39_am_roles`, `Rebuild39_games`;

-- 4. The repair logs of migrations 02 to 15.
DROP TABLE IF EXISTS
  `Rebuild_text_repairs`,                                        -- 02
  `Rebuild_zero_dates`,                                          -- 04
  `Rebuild_enum_fixes`, `Rebuild_enum_am_roles`,                 -- 06
  `Rebuild_complex_fixes`, `Rebuild_deleted_games`,              -- 08
  `Rebuild_deleted_players`, `Rebuild_deleted_moderators`,
  `Rebuild_timestamp_fixes`,                                     -- 09
  `Rebuild_zero_refs`, `Rebuild_zero_deleted_moderators`,        -- 11
  `Rebuild_zero_deleted_chat_messages`, `Rebuild_zero_deleted_social_users`,
  `Rebuild_zero_deleted_replacements`, `Rebuild_zero_deleted_wotw`,
  `Rebuild_gone_games`, `Rebuild_gone_auto_dusk`,                -- 12
  `Rebuild_gone_physics_processing`, `Rebuild_gone_game_orders`,
  `Rebuild_gone_moderators`, `Rebuild_gone_players`, `Rebuild_gone_locations`,
  `Rebuild_gone_exits`, `Rebuild_gone_item_templates`, `Rebuild_gone_items`,
  `Rebuild_gone_loc_exits`, `Rebuild_gone_move_orders`, `Rebuild_gone_item_orders`,
  `Rebuild_gone_player_locs`,
  `Rebuild_room_fixes`, `Rebuild_room_gone_members`,             -- 13
  `Rebuild_room_gone_messages`,
  `Rebuild_user_fixes`, `Rebuild_user_gone_bio`,                 -- 14
  `Rebuild_am_gone_roles`, `Rebuild_am_role_fixes`;              -- 15

-- 5. The old Fun Statistics SQL.
DROP TABLE IF EXISTS `Stats`;

-- Check: anything left of what this drops, or still naming it. Expect none at
-- cutover (the rebuild's procedures arrive in step B6). On a database that
-- already had the procedures, chat_setup_place_insert and physics_room_open
-- are listed until they are loaded again.
SELECT 'table' AS kind, TABLE_NAME AS name FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE() AND (TABLE_NAME LIKE 'Rebuild%' OR TABLE_NAME = 'Stats')
UNION ALL
SELECT 'column', CONCAT('Chat_users.', COLUMN_NAME) FROM information_schema.COLUMNS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Chat_users' AND COLUMN_NAME IN ('secret', 'last_view')
UNION ALL
SELECT 'trigger', TRIGGER_NAME FROM information_schema.TRIGGERS
 WHERE TRIGGER_SCHEMA = DATABASE()
   AND CAST(ACTION_STATEMENT AS BINARY) REGEXP 'last_view|Rebuild[0-9_]|`?Stats`?[^_]'
UNION ALL
SELECT ROUTINE_TYPE, ROUTINE_NAME FROM information_schema.ROUTINES
 WHERE ROUTINE_SCHEMA = DATABASE()
   AND CAST(ROUTINE_DEFINITION AS BINARY) REGEXP 'last_view|Rebuild[0-9_]|(FROM|JOIN|INTO|UPDATE) +`?Stats`?([^_]|$)'
UNION ALL
SELECT 'view', TABLE_NAME FROM information_schema.VIEWS
 WHERE TABLE_SCHEMA = DATABASE()
   AND CAST(VIEW_DEFINITION AS BINARY) REGEXP 'last_view|Rebuild[0-9_]|`Stats`';
