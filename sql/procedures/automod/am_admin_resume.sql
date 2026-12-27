-- am_admin_resume: start an automod game again that stopped on a post BGG
-- refused for good, or whose result is unknown.
--
-- Access: admin
-- Called by: POST /api/admin/automod-games/:id/resume
--   (server/src/automod/games.ts; new)
-- Parameters: p_user_id (the logged-in user, a level 1 admin); p_game_id
--   (Games.id); p_post_id (the BGG post (article id) the admin found the
--   post as in the thread: it counts as sent; NULL: it isn't there, so
--   Cassandra posts the same text again)
-- Returns: one row: wait_id (the outbox row the game now waits for)
-- Errors: not_allowed (not a level 1 admin); game_not_found (not an
--   automod game); am_not_stuck (the game isn't stopped on a failed post);
--   bad_automod_game (a post id that isn't a positive number)
--
-- Either way the game waits, as before, for the vote scanner to read the
-- post; the change is logged in AM_game_log.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_admin_resume`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_post_id int)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Start an automod game again that stopped on a post BGG refused for good, or whose result is unknown.'
BEGIN
  DECLARE v_state varchar(20);
  DECLARE v_wait, v_new int unsigned;
  DECLARE v_kind varchar(30);
  DECLARE v_subject varchar(250);
  DECLARE v_body mediumtext;
  DECLARE v_stuck tinyint DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF perm_active_level(p_user_id) IS NULL OR perm_active_level(p_user_id) <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF p_post_id IS NOT NULL AND p_post_id <= 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_game';
  END IF;

  START TRANSACTION;
  SELECT g.automod_state, g.automod_wait_action_id INTO v_state, v_wait
    FROM Games g WHERE g.id = p_game_id FOR UPDATE;
  IF v_state IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  SELECT b.kind, (b.sent_at IS NULL AND (b.gave_up_at IS NOT NULL OR b.sending_at IS NOT NULL)), t.subject, t.body
    INTO v_kind, v_stuck, v_subject, v_body
    FROM Bgg_actions b LEFT JOIN Bgg_action_texts t ON t.action_id = b.id
   WHERE b.id = v_wait FOR UPDATE;
  IF v_wait IS NULL OR NOT v_stuck OR v_kind <> 'thread_text' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_not_stuck';
  END IF;

  IF p_post_id IS NOT NULL THEN
    UPDATE Bgg_actions
       SET sending_at = COALESCE(sending_at, NOW(3)), sent_at = NOW(3), result_post_id = p_post_id, gave_up_at = NULL
     WHERE id = v_wait;
    SET v_new = v_wait;
    INSERT INTO AM_game_log (game_id, step, message)
    VALUES (p_game_id, 'admin', CONCAT((SELECT name FROM Users WHERE id = p_user_id), ' found the post in the thread (article ', p_post_id, ').'));
  ELSE
    CALL bgg_action_add_text('thread_text', p_game_id, NULL, NULL, v_subject, v_body, p_user_id, v_new);
    UPDATE Games SET automod_wait_action_id = v_new WHERE id = p_game_id;
    INSERT INTO AM_game_log (game_id, step, message)
    VALUES (p_game_id, 'admin', CONCAT((SELECT name FROM Users WHERE id = p_user_id), ' had the post sent again.'));
  END IF;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
  SELECT v_new AS wait_id;
END
