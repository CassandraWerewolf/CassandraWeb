-- bgg_action_add: record something BGG should be told (a post, an edit, a
-- GeekMail), for the jobs service to send (rebuild migration 30).
--
-- Access: none
-- Called by: am_game_create, am_step_apply, bgg_action_thread_made,
--   game_cancel, game_cancel_deleted_mods, game_cancel_stale, game_create,
--   game_seat_add, game_seat_remove, game_set_details, game_set_vote_counter,
--   password_request, seat_handover, seat_remove_deleted, seat_replacement_set,
--   signup_join and signup_leave, inside their transactions
-- Parameters: p_kind (Bgg_actions.kind); p_game_id, p_seat_id, p_user_id: the
--   ids it is about (NULL when not); p_requested_by: who caused it (NULL: the
--   jobs service)
-- Returns: nothing
-- Errors: none
--
-- Called inside the change's own transaction, so the action exists exactly
-- when the change does. Ids only: the jobs service writes the text when it
-- sends. A player-list edit already waiting for the game isn't added twice
-- (the unique key on pending_player_list): the waiting one will show the list
-- as it is when it goes.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `bgg_action_add`(
    IN p_kind varchar(30), IN p_game_id int unsigned, IN p_seat_id int unsigned, IN p_user_id int unsigned,
    IN p_requested_by int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Record something BGG should be told (a post, an edit, a GeekMail), for the jobs service to send (rebuild migration 30).'
BEGIN
  INSERT INTO Bgg_actions (kind, game_id, seat_id, user_id, requested_by)
  VALUES (p_kind, p_game_id, p_seat_id, p_user_id, p_requested_by)
  ON DUPLICATE KEY UPDATE id = id;
END
