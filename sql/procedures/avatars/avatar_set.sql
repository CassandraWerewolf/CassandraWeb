-- avatar_set: store (or clear) a user's BGG avatar file name in Bio.
--
-- Access: player, staff, admin, jobs
-- Called by: server/src/avatars/refresh.ts (avatarStore): POST
--   /api/me/avatar/refresh (phase 5, your own) and the daily job (phase 6)
--   (inventory: werewolf/php/avatar.php avatar_store)
-- Parameters: p_user_id; p_file: "<user id>-<BGG avatar id>.webp", or NULL for none
-- Returns: one row: avatar
-- Errors: bad_file (not our file name, or another user's)
--
-- Most users have no Bio row yet, so one is made if needed. The file must
-- already be in the avatars folder (refreshAvatar writes it first). Only our
-- names are stored: the old "Name.jpg" values can't come back.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `avatar_set`(IN p_user_id int unsigned, IN p_file varchar(60))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Store (or clear) a user''s BGG avatar file name in Bio.'
BEGIN
  IF p_file IS NOT NULL
     AND NOT (CAST(p_file AS BINARY) REGEXP '^[0-9]+-[0-9]+\\.webp$'
              AND CAST(p_file AS BINARY) LIKE CONCAT(p_user_id, '-%')) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_file';
  END IF;
  INSERT INTO Bio (user_id, avatar) VALUES (p_user_id, p_file)
    ON DUPLICATE KEY UPDATE avatar = VALUES(avatar);
  SELECT p_file AS avatar;
END
