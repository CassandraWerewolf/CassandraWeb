-- bgg_action_add: record something BGG should be told (a post, an edit, a
-- GeekMail), for the jobs service to send (rebuild migration 30).
--
-- Access: none
-- Called by: game_create, game_open_signup, game_set_details, game_cancel,
--   game_cancel_stale, game_set_vote_counter (inside their transactions);
--   the sign-up and replacement procedures from step 5.5b; password_request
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
