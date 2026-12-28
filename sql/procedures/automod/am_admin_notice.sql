-- am_admin_notice: an admin's message, posted by Cassandra in the thread of
-- every automod game still going (Decision J: through the outbox, so no
-- BGG password is needed).
--
-- Access: admin
-- Called by: POST /api/admin/automod-post (server/src/automod/games.ts;
--   inventory: the old admin page's "post to every automod game")
-- Parameters: p_user_id (the logged-in user, a level 1 admin); p_text (the
--   post, BBCode, 1-10,000 characters, not just spaces)
-- Returns: one row: games (how many threads it goes to)
-- Errors: not_allowed (not a level 1 admin); bad_automod_post (an empty or
--   too long post)
--
-- The games: automod games in Sign-up or In Progress that have a thread.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_admin_notice`(IN p_user_id int unsigned, IN p_text mediumtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'An admin''s message, posted by Cassandra in the thread of every automod game still going (Decision J: through the outbox, so no BGG password is needed).'
BEGIN
  DECLARE v_game, v_id int unsigned;
  DECLARE v_count int unsigned DEFAULT 0;
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE c_games CURSOR FOR
    SELECT g.id FROM Games g
     WHERE g.automod_state IS NOT NULL AND g.status IN ('Sign-up', 'In Progress') AND COALESCE(g.thread_id, 0) > 0
     ORDER BY g.id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF perm_active_level(p_user_id) IS NULL OR perm_active_level(p_user_id) <> 1 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF p_text IS NULL OR p_text NOT REGEXP '[^[:space:]]' OR CHAR_LENGTH(p_text) > 10000 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_post';
  END IF;

  START TRANSACTION;
  OPEN c_games;
  games: LOOP
    FETCH c_games INTO v_game;
    IF v_done THEN
      LEAVE games;
    END IF;
    CALL bgg_action_add_text('thread_text', v_game, NULL, NULL, NULL, p_text, p_user_id, v_id);
    INSERT INTO AM_game_log (game_id, step, message) VALUES (v_game, 'admin', CONCAT((SELECT name FROM Users WHERE id = p_user_id), ' posted a message to every automod game.'));
    SET v_count = v_count + 1;
  END LOOP;
  CLOSE c_games;
  COMMIT;
  SELECT v_count AS games;
END
