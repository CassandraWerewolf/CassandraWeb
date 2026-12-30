-- game_set_dates: change when a game starts and ends, and whether it starts
-- when full.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/dates (inventory: werewolf/edit_game.php s_date)
-- Parameters: p_user_id (the logged-in user), p_game_id, p_start, p_end (BGG
--   time, or NULL), p_swf (1: starts when full; p_start is then ignored)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor
--
-- A new start date clears the stale-game warning (stale_notice_at; Todd,
-- 2026-12-23: warnings stick until the game leaves Sign-up or its date
-- changes), so a game that goes stale again gets a fresh warning and 14 days.
--
-- A starts-when-full game's start date is the day it became one (game_create
-- sets today), and the stale-game rule counts a year from it
-- (game_stale_reason 'open'). So p_start is ignored for one: a game that
-- already starts when full keeps its date, and one that becomes one now gets
-- today. Otherwise a far-off date would keep it from ever going stale (Todd,
-- 2026-12-30).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_set_dates`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_start datetime, IN p_end datetime, IN p_swf tinyint)
  COMMENT 'Change when a game starts and ends, and whether it starts when full.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_status varchar(20);
  DECLARE v_swf varchar(3);
  DECLARE v_start datetime;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  SELECT swf, start_date INTO v_swf, v_start FROM Games WHERE id = p_game_id;
  SET v_start = IF(p_swf, IF(v_swf = 'Yes', v_start, CURDATE()), p_start);
  -- stale_notice_at first: MariaDB's SET reads the columns already changed.
  UPDATE Games
     SET stale_notice_at = IF(start_date <=> v_start, stale_notice_at, NULL),
         start_date = v_start, end_date = p_end, swf = IF(p_swf, 'Yes', 'No')
   WHERE id = p_game_id;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
