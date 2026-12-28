-- Undo 2026-12-rebuild-09-timestamp-defaults.sql: the time columns without
-- their now() defaults, Chat_rooms.created nullable again, and the values it
-- filled in (from Rebuild_timestamp_fixes) put back.
--
-- Run as root, with the site stopped, while Rebuild_timestamp_fixes exists.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = '';  -- the old zero-date values go back as they were

ALTER TABLE Auth_attempts   ALTER COLUMN created     DROP DEFAULT, ALGORITHM=INSTANT;
ALTER TABLE CC_info         ALTER COLUMN claim_time  DROP DEFAULT, ALGORITHM=INSTANT;
ALTER TABLE Chat_messages   ALTER COLUMN post_time   DROP DEFAULT, ALGORITHM=INSTANT;
ALTER TABLE Chat_users      ALTER COLUMN open        DROP DEFAULT,
                            ALTER COLUMN last_view   DROP DEFAULT, ALGORITHM=INSTANT;
ALTER TABLE Exits           ALTER COLUMN created     DROP DEFAULT, ALGORITHM=INSTANT;
ALTER TABLE Items           ALTER COLUMN created     DROP DEFAULT, ALGORITHM=INSTANT;
ALTER TABLE Locations       ALTER COLUMN created     DROP DEFAULT, ALGORITHM=INSTANT;
ALTER TABLE Game_day_log    ALTER COLUMN change_time DROP DEFAULT, ALGORITHM=INSTANT;
ALTER TABLE Remember_tokens ALTER COLUMN created     DROP DEFAULT, ALGORITHM=INSTANT;
ALTER TABLE Players MODIFY update_time timestamp NULL DEFAULT NULL ON UPDATE current_timestamp();
ALTER TABLE Chat_rooms MODIFY created datetime DEFAULT NULL;

UPDATE Chat_rooms r JOIN Rebuild_timestamp_fixes f ON f.tbl = 'Chat_rooms' AND f.k1 = r.id
   SET r.created = f.old_value;
UPDATE Chat_users u JOIN Rebuild_timestamp_fixes f ON f.tbl = 'Chat_users' AND f.k1 = u.user_id AND f.k2 = u.room_id
   SET u.open = f.old_value;

DROP TABLE Rebuild_timestamp_fixes;
