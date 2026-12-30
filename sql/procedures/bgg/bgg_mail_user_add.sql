-- bgg_mail_user_add: queue a GeekMail from Cassandra to one person, with its
-- text, for the outbox to send (kind mail_user_text, rebuild migration 40).
--
-- It has no game, and the outbox keeps a copy of a mail_user_text with no game
-- in Cassandra's BGG Sent folder (server/src/jobs/bggTexts.ts, bggWriteFor):
-- only the stale-game job's mails should come through here.
--
-- Access: jobs
-- Called by: the daily stale-game job (server/src/jobs/staleGames.ts: one
--   GeekMail per moderator listing their canceled or warned games)
-- Parameters: p_user_id (who gets it), p_subject, p_body (BGG markup)
-- Returns: one row: id (the Bgg_actions row)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `bgg_mail_user_add`(
    IN p_user_id int unsigned, IN p_subject varchar(250), IN p_body mediumtext)
  COMMENT 'Queue a GeekMail from Cassandra to one person, with its text, for the outbox to send (kind mail_user_text, rebuild migration 40).'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_id int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  START TRANSACTION;
  CALL bgg_action_add_text('mail_user_text', NULL, NULL, p_user_id, p_subject, p_body, NULL, v_id);
  COMMIT;
  SELECT v_id AS id;
END
