-- signup_post_thread: the BGG thread a player may post "I signed up" in: the
-- game's own thread, while it is in Sign-up and they hold a seat in it.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/signup/post (server/src/games/bggAsUser.ts
--   postSignupReply; inventory: werewolf/sign_me_up.php's "Post a message
--   in the sign-up thread" form)
-- Parameters: p_user_id (the logged-in user), p_game_id (Games.id)
-- Returns: one row: thread_id
-- Errors: not_allowed (a blocked user); game_not_found; not_in_signup;
--   not_signed_up; no_thread (the game has no BGG thread yet)
--
-- Only the check: the post itself goes to BGG as the player, with the BGG
-- password they type (or saved in their browser), and nothing is stored.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `signup_post_thread`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The BGG thread a player may post "I signed up" in: the game''s own thread, while it is in Sign-up and they hold a seat in it.'
BEGIN
  DECLARE v_status varchar(20) DEFAULT NULL;
  DECLARE v_thread int unsigned DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_status = NULL;
  IF perm_active_level(p_user_id) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  SELECT status, thread_id INTO v_status, v_thread FROM Games WHERE id = p_game_id;
  IF v_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF v_status <> 'Sign-up' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_in_signup';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM Players p
                  WHERE p.game_id = p_game_id AND p.user_id = p_user_id
                    AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_signed_up';
  END IF;
  IF v_thread IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'no_thread';
  END IF;
  SELECT v_thread AS thread_id;
END
