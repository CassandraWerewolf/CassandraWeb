-- game_set_dates: change when a game starts and ends, and whether it starts
-- when full.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/dates (inventory: werewolf/edit_game.php s_date)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_start, p_end (BGG
--   time, or NULL), p_swf (1: starts when full)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor
--
-- A new start date clears the stale-game warning (stale_notice_at; Todd,
-- 2026-12-23: warnings stick until the game leaves Sign-up or its date
-- changes), so a game that goes stale again gets a fresh warning and 14 days.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_set_dates`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_start datetime, IN p_end datetime, IN p_swf tinyint)
  COMMENT 'Change when a game starts and ends, and whether it starts when full.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_status varchar(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  -- stale_notice_at first: MariaDB's SET reads the columns already changed.
  UPDATE Games
     SET stale_notice_at = IF(start_date <=> p_start, stale_notice_at, NULL),
         start_date = p_start, end_date = p_end, swf = IF(p_swf, 'Yes', 'No')
   WHERE id = p_game_id;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
