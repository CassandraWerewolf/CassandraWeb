-- game_set_details: change a game's title, description, BGG thread, player
-- limit or complexity; only the parts named are changed.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/details (inventory: werewolf/edit_game.php
--   s_name, s_description, s_thread, s_maxplayers, s_complex)
-- Parameters: p_user_id (the logged-in user), p_game_id; for each part a flag
--   (1: change it) and its value: p_set_title, p_title (1-200);
--   p_set_description, p_description (cleaned HTML or NULL); p_set_thread,
--   p_thread_id (Node has found it on BGG); p_set_max_players, p_max_players
--   (or NULL: no limit); p_set_complex, p_complex
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; bad_title; thread_in_use
--
-- A new complexity carries down to the game's sub-threads (they copy their
-- parent's). A new player limit on a game in Sign-up updates full_since (the
-- stale rule) and the player-list post, which shows the limit.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_set_details`(
    IN p_user_id int unsigned, IN p_game_id int unsigned,
    IN p_set_title tinyint, IN p_title varchar(200),
    IN p_set_description tinyint, IN p_description mediumtext,
    IN p_set_thread tinyint, IN p_thread_id int,
    IN p_set_max_players tinyint, IN p_max_players int,
    IN p_set_complex tinyint, IN p_complex varchar(10))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Change a game''s title, description, BGG thread, player limit or complexity; only the parts named are changed.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_set_title AND (p_title IS NULL OR TRIM(p_title) = '') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_title';
  END IF;
  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  IF p_set_thread AND EXISTS (SELECT 1 FROM Games WHERE thread_id = p_thread_id AND id <> p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'thread_in_use';
  END IF;
  IF p_set_title THEN
    UPDATE Games SET title = TRIM(p_title) WHERE id = p_game_id;
  END IF;
  IF p_set_description THEN
    UPDATE Games SET description = p_description WHERE id = p_game_id;
  END IF;
  IF p_set_thread THEN
    UPDATE Games SET thread_id = p_thread_id WHERE id = p_game_id;
  END IF;
  IF p_set_complex THEN
    UPDATE Games SET complex = p_complex WHERE id = p_game_id OR parent_game_id = p_game_id;
  END IF;
  IF p_set_max_players THEN
    UPDATE Games SET max_players = p_max_players WHERE id = p_game_id;
    IF v_status = 'Sign-up' THEN
      CALL game_full_since_update(p_game_id);
      CALL bgg_action_add('player_list', p_game_id, NULL, NULL, p_user_id);
    END IF;
  END IF;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
