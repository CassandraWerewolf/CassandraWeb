-- bgg_action_add_text: record a BGG post, GeekMail or new thread whose text
-- is written now and stored with it (rebuild migration 40), for the jobs
-- service to send: what Cassandra says must stay what was true when it was
-- asked for (automod's dawn post names who was killed then).
--
-- Access: none
-- Called by: am_admin_notice, am_admin_resume, am_game_create, am_step_apply
--   and bgg_mail_user_add, inside their transactions
-- Parameters: p_kind: 'thread_text' (a reply in the game's thread),
--   'mail_players_text' (GeekMail to the game's current seat holders),
--   'mail_user_text' (GeekMail to p_user_id) or 'thread_create' (a new
--   thread for the game); p_game_id, p_seat_id, p_user_id: the ids it is
--   about (NULL when not); p_subject (GeekMail and new threads; NULL for a
--   reply); p_body (BGG markup); p_requested_by: who caused it (NULL: the
--   jobs service)
-- Returns: OUT p_id: the new Bgg_actions row
-- Errors: none (the caller passes one of the four kinds and a body)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `bgg_action_add_text`(
    IN p_kind varchar(30), IN p_game_id int unsigned, IN p_seat_id int unsigned, IN p_user_id int unsigned,
    IN p_subject varchar(250), IN p_body mediumtext, IN p_requested_by int unsigned, OUT p_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Record a BGG post, GeekMail or new thread whose text is written now and stored with it (rebuild migration 40), for the jobs service to send: what Cassandra says must stay what was true when it was asked for (automod''s dawn post names who was killed then).'
BEGIN
  INSERT INTO Bgg_actions (kind, game_id, seat_id, user_id, requested_by)
  VALUES (p_kind, p_game_id, p_seat_id, p_user_id, p_requested_by);
  SET p_id = LAST_INSERT_ID();
  INSERT INTO Bgg_action_texts (action_id, subject, body) VALUES (p_id, p_subject, p_body);
END
