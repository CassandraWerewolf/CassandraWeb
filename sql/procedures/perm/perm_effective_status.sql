-- perm_effective_status: a game's status for the permission rules. A
-- sub-thread takes its parent's, since the parent decides whether the game
-- is over.
--
-- Access: none
-- Called by: chat_mark_all_read, chat_message_versions, chat_messages,
--   chat_read_window, chat_rooms_view, chat_search, chat_setup_check,
--   chat_setup_lock, chat_thread_messages, game_chat_rooms, game_seat_remove,
--   game_seats, game_summary, game_vote_ids_hidden, live_message, note_set,
--   notes_for_game, order_seat, perm_can_edit_game, perm_can_read_chat_room,
--   perm_can_use_game_chat, perm_game, physics_player_seat, physics_run,
--   physics_run_now, physics_schedules, physics_setup_lock, physics_setup_view,
--   player_games_played, player_result_counts, seat_handover,
--   seat_replacement_set and stats_refresh (inventory:
--   werewolf/php/permissions.php, perm_game and game_effective_status)
-- Parameters: p_game_id
-- Returns: the status, or NULL for an unknown game
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `perm_effective_status`(p_game_id int unsigned)
  RETURNS varchar(20)
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A game''s status for the permission rules. A sub-thread takes its parent''s, since the parent decides whether the game is over.'
BEGIN
  DECLARE v_status varchar(20) DEFAULT NULL;
  DECLARE v_parent_status varchar(20) DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_status = NULL;
  SELECT g.status, p.status
    INTO v_status, v_parent_status
    FROM Games g
    LEFT JOIN Games p ON p.id = g.parent_game_id
   WHERE g.id = p_game_id;
  IF v_status = 'Sub-Thread' AND v_parent_status IS NOT NULL THEN
    RETURN v_parent_status;
  END IF;
  RETURN v_status;
END
