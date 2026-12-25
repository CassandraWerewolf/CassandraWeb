-- game_delete: delete a game that hasn't started, with its sub-threads and
-- everything that belongs to them, in one transaction.
--
-- Access: player, staff, admin
-- Called by: DELETE /api/games/:id (inventory: werewolf/delete_game.php)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: one row: games_deleted (the game plus its sub-threads)
-- Errors: game_not_found; not_allowed (not a moderator of the game, and not
--   an Admin); game_started (only Sign-up, Scheduled and Unknown games can be
--   deleted)
--
-- The same rules as delete_game.php: a moderator of the game, or an Admin
-- (level 1), may delete it before it starts. The checks run here too, on the
-- locked game row, so nothing changes between the check and the delete.
-- Unlike the old page, nothing is left behind: the old trigger missed the
-- physics world, orders, auto-dusk settings, the day log and sub-threads, and
-- the foreign keys now refuse a delete that misses anything.

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_delete`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Delete a game that hasn''t started, with its sub-threads and everything that belongs to them, in one transaction.'
BEGIN
  DECLARE v_status varchar(20) DEFAULT NULL;
  DECLARE v_count int unsigned DEFAULT 0;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_status = NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS games_to_delete;
    RESIGNAL;
  END;

  START TRANSACTION;

  SELECT status INTO v_status FROM Games WHERE id = p_game_id FOR UPDATE;
  IF v_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM Moderators WHERE game_id = p_game_id AND user_id = p_user_id)
     AND NOT EXISTS (SELECT 1 FROM Users WHERE id = p_user_id AND level = 1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF v_status NOT IN ('Sign-up', 'Scheduled', 'Unknown') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_started';
  END IF;

  -- The game and its sub-threads (and theirs), for game_delete_rows.
  DROP TEMPORARY TABLE IF EXISTS games_to_delete;
  CREATE TEMPORARY TABLE games_to_delete (id int unsigned PRIMARY KEY, depth int unsigned NOT NULL);
  INSERT INTO games_to_delete (id, depth)
    WITH RECURSIVE family (id, depth) AS (
      SELECT p_game_id, 0
      UNION ALL
      SELECT g.id, f.depth + 1 FROM Games g JOIN family f ON g.parent_game_id = f.id
    )
    SELECT id, depth FROM family;
  SELECT COUNT(*) INTO v_count FROM games_to_delete;

  CALL game_delete_rows();

  DROP TEMPORARY TABLE games_to_delete;
  COMMIT;
  SELECT v_count AS games_deleted;
END
