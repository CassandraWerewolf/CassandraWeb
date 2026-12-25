-- game_open_signup: a Scheduled game gets its sign-up thread and opens for
-- sign-ups.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/signup-open (inventory: werewolf/move_to_signup.php)
-- Parameters: p_user_id (the logged-in user), p_game_id; then as game_create:
--   p_title (trimmed, 1-200); p_thread_id (the BGG sign-up thread, which Node
--   has found on BGG); p_description (cleaned HTML, or NULL); p_swf (1: starts
--   when full, and the start date is today); p_start (BGG time; ignored when
--   p_swf); p_approx_length (days, or NULL); p_max_players (or NULL: no
--   limit); p_complex; p_speed ('Standard' or 'Fast'); p_dusk, p_dawn (BGG
--   clock times, Standard); p_day_length, p_night_length (Fast)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; moderators_only (as the old page:
--   the game's moderators, not admins); not_scheduled; bad_title;
--   thread_in_use
--
-- The old page rewrote the row with REPLACE INTO, which deletes it first: the
-- co-moderators went with it (an old bug). Here it is an UPDATE, and the
-- player-list post is recorded in Bgg_actions as for a new game.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_open_signup`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_title varchar(200), IN p_thread_id int,
    IN p_description mediumtext, IN p_swf tinyint, IN p_start datetime, IN p_approx_length int,
    IN p_max_players int, IN p_complex varchar(10), IN p_speed varchar(10), IN p_dusk time, IN p_dawn time,
    IN p_day_length time, IN p_night_length time)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A Scheduled game gets its sign-up thread and opens for sign-ups.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_title IS NULL OR TRIM(p_title) = '' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_title';
  END IF;
  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 1, v_status);
  IF v_status <> 'Scheduled' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_scheduled';
  END IF;
  IF EXISTS (SELECT 1 FROM Games WHERE thread_id = p_thread_id AND id <> p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'thread_in_use';
  END IF;
  UPDATE Games
     SET status = 'Sign-up', title = TRIM(p_title), thread_id = p_thread_id, description = p_description,
         swf = IF(p_swf, 'Yes', 'No'), start_date = IF(p_swf, CURDATE(), p_start), aprox_length = p_approx_length,
         max_players = p_max_players, complex = p_complex, deadline_speed = p_speed, lynch_time = p_dusk,
         na_deadline = p_dawn, day_length = p_day_length, night_length = p_night_length
   WHERE id = p_game_id;
  CALL bgg_action_add('player_list', p_game_id, NULL, NULL, p_user_id);
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
