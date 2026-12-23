-- Undo 2026-12-rebuild-02-utf8mb4.sql: put the twice-encoded rows back as
-- they were, then the tables back to latin1 and their MEDIUMTEXT columns back
-- to TEXT.
--
-- Run as root, with the site stopped, and only while Rebuild_text_repairs
-- still exists (it holds each repaired row's old bytes). It rebuilds every
-- table again; allow several minutes.
--
-- Strict mode is on for the conversion on purpose: a character written since
-- the migration that latin1 can't hold (an emoji, say) makes its table's ALTER
-- stop with an error instead of turning it into "?". Fix or remove such rows
-- by hand, then run this file again: step 1 is skipped once the log is gone,
-- and converting a table that is already latin1 changes nothing. If that's
-- too much, restore the full backup taken before the migration instead.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = '';

-- 1. The repaired rows back to their old text, newest pass first.
DELIMITER //
CREATE PROCEDURE rebuild_unrepair_text()
BEGIN
  DECLARE done BOOL DEFAULT FALSE;
  DECLARE v_tbl, v_col VARCHAR(64);
  DECLARE v_key VARCHAR(500);
  DECLARE v_old MEDIUMBLOB;
  DECLARE keep_times TEXT;
  DECLARE cur CURSOR FOR SELECT tbl, col, row_key, old_bytes FROM Rebuild_text_repairs ORDER BY pass DESC, id DESC;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET done = TRUE;
  OPEN cur;
  each_row: LOOP
    FETCH cur INTO v_tbl, v_col, v_key, v_old;
    IF done THEN LEAVE each_row; END IF;
    SET keep_times = NULL;
    SELECT GROUP_CONCAT(CONCAT(', `', column_name, '` = `', column_name, '`') SEPARATOR '')
      INTO keep_times
      FROM information_schema.columns
     WHERE table_schema = DATABASE() AND table_name = v_tbl AND extra LIKE '%on update%';
    SET done = FALSE;
    -- The old bytes read as latin1 are the text exactly as it was before this pass.
    SET @old = v_old;
    SET @sql = CONCAT('UPDATE `', v_tbl, '` SET `', v_col, '` = CONVERT(? USING latin1)', IFNULL(keep_times, ''), ' WHERE ', v_key);
    PREPARE s FROM @sql; EXECUTE s USING @old; DEALLOCATE PREPARE s;
  END LOOP;
  CLOSE cur;
END //
DELIMITER ;

CALL rebuild_unrepair_text();
DROP PROCEDURE rebuild_unrepair_text;

-- 2. latin1 again (strict, see above), and TEXT columns back to TEXT.
SET SESSION sql_mode = 'STRICT_ALL_TABLES';

ALTER DATABASE CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;

ALTER TABLE AM_roles           CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY action_desc text DEFAULT NULL, MODIFY view_result text DEFAULT NULL;
ALTER TABLE AM_template        CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY description text NOT NULL;
ALTER TABLE Auth_attempts      CONVERT TO CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;
-- Separately: in the same statement, CONVERT TO overrides the MODIFY.
ALTER TABLE Auth_attempts      MODIFY kind varchar(16) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL;
ALTER TABLE Auto_dusk          CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Bio                CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY comments text DEFAULT NULL COMMENT 'Anything Else',
  MODIFY family text DEFAULT NULL COMMENT 'Family',
  MODIFY free_hours text DEFAULT NULL COMMENT 'Typical Hours to Play WW',
  MODIFY job text DEFAULT NULL COMMENT 'Job',
  MODIFY mbti text DEFAULT NULL COMMENT '<a href=''http://en.wikipedia.org/wiki/MBTI''>MBTI</a>',
  MODIFY name_origin text DEFAULT NULL COMMENT 'Origin of Username',
  MODIFY religion text DEFAULT NULL COMMENT 'Religion';
ALTER TABLE CC_info            CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY desc_error text DEFAULT NULL;
ALTER TABLE CC_players         CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Chat_messages      CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY message text NOT NULL;
ALTER TABLE Chat_rooms         CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Chat_users         CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Exits              CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY comment text DEFAULT NULL, MODIFY travel_text text DEFAULT NULL;
ALTER TABLE Games              CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY description text DEFAULT NULL;
ALTER TABLE Game_day_log       CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Game_orders        CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Game_series        CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Items              CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY description text DEFAULT NULL;
ALTER TABLE Item_orders        CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Item_templates     CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY description text DEFAULT NULL;
-- Separately (CONVERT TO overrides a MODIFY in the same statement): it was Spanish.
ALTER TABLE Item_templates     MODIFY description text CHARACTER SET latin1 COLLATE latin1_spanish_ci DEFAULT NULL;
ALTER TABLE Locations          CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY comment text DEFAULT NULL, MODIFY description text DEFAULT NULL;
ALTER TABLE Loc_exits          CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Misc_users         CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY google_calendar text DEFAULT NULL;
ALTER TABLE Moderators         CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY comment text DEFAULT NULL;
ALTER TABLE Move_orders        CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Physics_processing CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Players            CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY ga_desc text DEFAULT NULL, MODIFY mod_comment text DEFAULT NULL, MODIFY user_comment text DEFAULT NULL;
ALTER TABLE Posts              CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY `text` text NOT NULL;
ALTER TABLE Post_collect_slots CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Replacements       CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY rep_comment text DEFAULT NULL;
ALTER TABLE Roles              CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Social_sites       CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Social_users       CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Stats              CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY `sql` text NOT NULL;
ALTER TABLE Tally              CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Timezones          CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Users              CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Votes              CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci,
  MODIFY misc text DEFAULT NULL;
ALTER TABLE Wolfy_awards       CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Wolfy_games        CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Wolfy_players      CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;
ALTER TABLE Wotw               CONVERT TO CHARACTER SET latin1 COLLATE latin1_swedish_ci;

-- 3. The log is no longer needed.
DROP TABLE Rebuild_text_repairs;
