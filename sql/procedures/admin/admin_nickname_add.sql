-- admin_nickname_add: add a vote nickname for a player. The vote scanner
-- reads the list at each scan (votes_nicknames), so it counts from then on.
--
-- Access: admin
-- Called by: POST /api/admin/vote-nicknames (server/src/api/routes/admin.ts)
--   (inventory: bin/short.txt)
-- Parameters: p_user_id: the player; p_nickname: trimmed and lower-cased
--   here, then 1-50 characters
-- Returns: one row: id, nickname (as stored)
-- Errors: bad_nickname; account_not_found; nickname_taken (any player's,
--   this one's included)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `admin_nickname_add`(
  IN p_user_id int unsigned,
  IN p_nickname varchar(200)
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Add a vote nickname for a player. The vote scanner reads the list at each scan (votes_nicknames), so it counts from then on.'
BEGIN
  DECLARE v_nickname varchar(200) DEFAULT LOWER(REGEXP_REPLACE(COALESCE(p_nickname, ''), '^[[:space:]]+|[[:space:]]+$', ''));
  DECLARE EXIT HANDLER FOR 1062
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'nickname_taken';

  IF CHAR_LENGTH(v_nickname) NOT BETWEEN 1 AND 50 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_nickname';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM Users u WHERE u.id = p_user_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'account_not_found';
  END IF;
  IF EXISTS (SELECT 1 FROM Vote_nicknames n WHERE n.nickname = v_nickname) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'nickname_taken';
  END IF;
  INSERT INTO Vote_nicknames (user_id, nickname) VALUES (p_user_id, v_nickname);
  SELECT LAST_INSERT_ID() AS id, v_nickname AS nickname;
END
