-- signup_lock_game: the checks joining, confirming and leaving start with, on
-- the locked game row (so two players can't both take the last place).
--
-- Access: none
-- Called by: signup_join, signup_confirm, signup_leave, inside their
--   transactions (inventory: werewolf/sign_me_up.php's opening checks)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: nothing
-- Errors: not_allowed (a blocked user); game_not_found; not_in_signup (only
--   while the game is in Sign-up, as the old page)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `signup_lock_game`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The checks joining, confirming and leaving start with, on the locked game row (so two players can''t both take the last place).'
BEGIN
  DECLARE v_status varchar(20) DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_status = NULL;
  IF perm_active_level(p_user_id) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  SELECT status INTO v_status FROM Games WHERE id = p_game_id FOR UPDATE;
  IF v_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF v_status <> 'Sign-up' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_in_signup';
  END IF;
END
