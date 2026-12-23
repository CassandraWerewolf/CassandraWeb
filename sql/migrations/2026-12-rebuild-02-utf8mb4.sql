-- Rebuild phase 3, step 2: move every table to utf8mb4, and repair the text
-- that was stored twice-encoded.
--
-- Today 39 tables are latin1 (MariaDB's latin1 is Windows-1252: it has é, ñ,
-- curly quotes and dashes, but no emoji or most other scripts). The site has
-- connected in UTF-8 since at least 2019, so MariaDB converted what it could
-- and stored "?" for any character latin1 lacks; those can't be recovered.
-- The audit (bin/rebuild-db-audit.php, section 7) found two kinds of
-- non-ASCII text:
--   - proper latin1 (most rows: "é" stored as the one byte E9). Converting the
--     table turns it into the same characters in utf8mb4.
--   - UTF-8 bytes stored as latin1 characters (about 730 rows on the dev VM:
--     624 chat messages, 55 location descriptions, 25 role names, ...). These
--     read garbled today ("Ã©" for "é", "â€™" for "’"). After converting the
--     table, step 3 below reads those characters back as the UTF-8 they were.
-- A few rows were garbled twice over, so the repair runs twice.
--
-- Steps:
--   1. Note which columns are latin1 now (only those are repaired).
--   2. Convert the database default, the 39 latin1 tables and Auth_attempts
--      (already utf8mb4, under an older collation) to utf8mb4 with the
--      collation utf8mb4_uca1400_ai_ci. TEXT columns become MEDIUMTEXT, so
--      each still holds as many characters as before (a character can take up
--      to 4 bytes in utf8mb4). Remember_tokens stays ascii: it holds only hex.
--      Auth_attempts.kind stays ascii too (short codes such as 'login');
--      CONVERT TO would otherwise make it utf8mb4.
--   3. Repair the twice-encoded rows. A row is repaired only if (a) it has
--      non-ASCII text, (b) that text fits latin1 exactly, so its old bytes can
--      be recovered, and (c) those bytes are valid UTF-8 and read differently.
--      Proper latin1 text never passes (c): "é" alone is byte E9, which isn't
--      valid UTF-8. Each repaired row's key and old bytes go into
--      Rebuild_text_repairs, so the rollback can put them back exactly; keep
--      that table until the rebuild is live and settled. The repair keeps
--      update_time / last_updated as they were. The update triggers act only
--      on status, phase and chat post limits, so they don't fire.
--   4. Stop with an error if any latin1 column is left.
--
-- Views, functions and triggers still carry utf8mb3 settings; step 3 of the
-- phase recreates them. They keep working meanwhile: utf8mb4 is a superset.
-- The old site keeps connecting in utf8 (3-byte), so it shows "?" for the few
-- 4-byte characters (emoji) until the new site, which connects in utf8mb4.
--
-- Run once, after a full backup, as root, with the site stopped: it rebuilds
-- every table (Posts is about 3.5 GB; allow several minutes). It ends with a
-- count of the repaired rows by column.
-- To undo: 2026-12-rebuild-02-utf8mb4-rollback.sql

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = '';

-- 1. The latin1 columns, before anything changes.
CREATE TEMPORARY TABLE rebuild_latin1_columns
  SELECT c.table_name AS tbl, c.column_name AS col
    FROM information_schema.columns c
    JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
   WHERE c.table_schema = DATABASE() AND t.table_type = 'BASE TABLE' AND c.character_set_name = 'latin1';

-- The repair log (kept for the rollback).
CREATE TABLE Rebuild_text_repairs (
  id int unsigned NOT NULL AUTO_INCREMENT,
  pass tinyint unsigned NOT NULL COMMENT '1 or 2: the second pass fixes text garbled twice',
  tbl varchar(64) NOT NULL,
  col varchar(64) NOT NULL,
  row_key varchar(500) NOT NULL COMMENT 'The row, as a WHERE clause: `id`=''42''',
  old_bytes mediumblob NOT NULL COMMENT 'The text before this pass, as latin1 bytes',
  new_text mediumtext NOT NULL COMMENT 'The text after this pass',
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Rebuild migration 02: rows whose twice-encoded text was repaired. Drop once the rebuild is settled.';

-- 2. utf8mb4 everywhere.
ALTER DATABASE CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

ALTER TABLE AM_roles           CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE AM_template        CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Auth_attempts      CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
-- Separately: in the same statement, CONVERT TO overrides the MODIFY.
ALTER TABLE Auth_attempts      MODIFY kind varchar(16) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL;
ALTER TABLE Auto_dusk          CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Bio                CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE CC_info            CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE CC_players         CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Chat_messages      CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Chat_rooms         CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Chat_users         CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Exits              CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Games              CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Game_day_log       CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Game_orders        CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Game_series        CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Items              CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Item_orders        CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Item_templates     CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Locations          CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Loc_exits          CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Misc_users         CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Moderators         CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Move_orders        CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Physics_processing CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Players            CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Posts              CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Post_collect_slots CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Replacements       CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Roles              CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Social_sites       CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Social_users       CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Stats              CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Tally              CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Timezones          CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Users              CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Votes              CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Wolfy_awards       CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Wolfy_games        CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Wolfy_players      CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
ALTER TABLE Wotw               CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

-- 3 and 4. The repair, column by column, as a procedure that runs once and goes.
DELIMITER //
CREATE PROCEDURE rebuild_repair_text(IN pass_no TINYINT)
BEGIN
  DECLARE done BOOL DEFAULT FALSE;
  DECLARE v_tbl, v_col VARCHAR(64);
  DECLARE row_key, keep_times, col_q, lat, bytes, fixed, cond TEXT;
  DECLARE cur CURSOR FOR SELECT tbl, col FROM rebuild_latin1_columns ORDER BY tbl, col;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = TRUE;

  -- 4. Every latin1 column must be gone by now (a table this file doesn't list would be left).
  IF EXISTS (SELECT 1 FROM information_schema.columns c
               JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
              WHERE c.table_schema = DATABASE() AND t.table_type = 'BASE TABLE' AND c.character_set_name = 'latin1') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A latin1 column is left: add its table to step 2 of this migration';
  END IF;

  OPEN cur;
  each_column: LOOP
    FETCH cur INTO v_tbl, v_col;
    IF done THEN LEAVE each_column; END IF;

    -- The row's key as SQL that builds a WHERE clause, for example
    -- CONCAT('`user_id`=', QUOTE(`user_id`), ' AND ', '`game_id`=', QUOTE(`game_id`)).
    SELECT CONCAT('CONCAT(', GROUP_CONCAT(CONCAT('''`', column_name, '`='', QUOTE(`', column_name, '`)')
                                          ORDER BY ordinal_position SEPARATOR ', '' AND '', '), ')')
      INTO row_key
      FROM information_schema.key_column_usage
     WHERE table_schema = DATABASE() AND table_name = v_tbl AND constraint_name = 'PRIMARY';
    -- Columns that would change on any UPDATE keep their value.
    SELECT GROUP_CONCAT(CONCAT(', `', column_name, '` = `', column_name, '`') SEPARATOR '')
      INTO keep_times
      FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = v_tbl AND extra LIKE '%on update%';

    SET col_q = CONCAT('`', v_col, '`');
    SET lat   = CONCAT('CONVERT(', col_q, ' USING latin1)');          -- the text as latin1
    SET bytes = CONCAT('CAST(', lat, ' AS BINARY)');                   -- the bytes stored before
    SET fixed = CONCAT('CONVERT(', bytes, ' USING utf8mb4)');          -- those bytes read as UTF-8
    SET cond  = CONCAT(
      'CHAR_LENGTH(', col_q, ') < LENGTH(', col_q, ')',                                  -- (a) non-ASCII
      ' AND CAST(CONVERT(', lat, ' USING utf8mb4) AS BINARY) = CAST(', col_q, ' AS BINARY)',  -- (b) fits latin1 exactly
      ' AND CAST(', fixed, ' AS BINARY) = ', bytes,                                      -- (c) valid UTF-8 ...
      ' AND CAST(', fixed, ' AS BINARY) <> CAST(', col_q, ' AS BINARY)');                --     ... that reads differently

    SET @sql = CONCAT('INSERT INTO Rebuild_text_repairs (pass, tbl, col, row_key, old_bytes, new_text) SELECT ',
      pass_no, ', ', QUOTE(v_tbl), ', ', QUOTE(v_col), ', ', row_key, ', ', bytes, ', ', fixed,
      ' FROM `', v_tbl, '` WHERE ', cond);
    PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;

    SET @sql = CONCAT('UPDATE `', v_tbl, '` SET ', col_q, ' = ', fixed, IFNULL(keep_times, ''), ' WHERE ', cond);
    PREPARE s FROM @sql; EXECUTE s; DEALLOCATE PREPARE s;
  END LOOP;
  CLOSE cur;
END //
DELIMITER ;

CALL rebuild_repair_text(1);
CALL rebuild_repair_text(2);
DROP PROCEDURE rebuild_repair_text;
DROP TEMPORARY TABLE rebuild_latin1_columns;

-- What was repaired.
SELECT pass, CONCAT(tbl, '.', col) AS `column`, COUNT(*) AS `rows repaired`
  FROM Rebuild_text_repairs GROUP BY pass, tbl, col ORDER BY pass, tbl, col;
