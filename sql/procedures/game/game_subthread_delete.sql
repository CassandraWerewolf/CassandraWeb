-- game_subthread_delete: remove one of a game's sub-threads, with everything
-- that belongs to it (its posts, votes, chat rooms...).
--
-- Access: player, staff, admin
-- Called by: DELETE /api/games/:id/subthreads/:sub (inventory:
--   werewolf/edit_game.php d_subthread)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_subthread_id
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; subthread_not_found (not
--   a sub-thread of this game)
--
-- As the old page, only a sub-thread of this very game. Unlike it, nothing is
-- left behind: game_delete_rows removes every row (the old trigger missed
-- several tables).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_subthread_delete`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_subthread_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Remove one of a game''s sub-threads, with everything that belongs to it (its posts, votes, chat rooms...).'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS games_to_delete;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  IF NOT EXISTS (SELECT 1 FROM Games WHERE id = p_subthread_id AND parent_game_id = p_game_id AND status = 'Sub-Thread' FOR UPDATE) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'subthread_not_found';
  END IF;
  DROP TEMPORARY TABLE IF EXISTS games_to_delete;
  CREATE TEMPORARY TABLE games_to_delete (id int unsigned PRIMARY KEY, depth int unsigned NOT NULL);
  INSERT INTO games_to_delete (id, depth)
    WITH RECURSIVE family (id, depth) AS (
      SELECT p_subthread_id, 0
      UNION ALL
      SELECT g.id, f.depth + 1 FROM Games g JOIN family f ON g.parent_game_id = f.id
    )
    SELECT id, depth FROM family;
  CALL game_delete_rows();
  DROP TEMPORARY TABLE games_to_delete;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
