-- bgg_password_claim: take a password GeekMail to send it now, setting the
-- new password it carries.
--
-- Access: jobs
-- Called by: the jobs service's outbox loop (server/src/jobs/outbox.ts)
--   (inventory: werewolf/signup.php, its password update)
-- Parameters: p_id: the Bgg_actions row (kind password_geekmail); p_hash: the
--   new password's hash (server/src/auth/passwords.ts hashPassword)
-- Returns: no row when it can't be taken (already taken, sent or given up).
--   Else one row: id, attempts (counting this one), user_name
-- Errors: bad_hash (p_hash isn't an Argon2id hash: new passwords are stored
--   only that way since step 7.3, as auth_password_change checks)
--
-- One transaction: the row is taken and the password replaced together. The
-- password itself is made by the jobs service just before and exists only in
-- its memory until the GeekMail carries it. As the old page: the old password
-- stops working, and other logins aren't ended (anyone can ask for anyone's
-- password; the limits are per name and per connection).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `bgg_password_claim`(IN p_id int unsigned, IN p_hash varchar(255))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Take a password GeekMail to send it now, setting the new password it carries.'
BEGIN
  DECLARE v_user int unsigned DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_hash IS NULL
     OR CAST(p_hash AS BINARY) NOT REGEXP '^\\$argon2id\\$v=19\\$m=[0-9]{5,7},t=[0-9]{1,2},p=[0-9]{1,2}\\$[A-Za-z0-9+/]{22}\\$[A-Za-z0-9+/]{43}$' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_hash';
  END IF;

  START TRANSACTION;
  SET v_user = (SELECT user_id FROM Bgg_actions
                 WHERE id = p_id AND kind = 'password_geekmail'
                   AND sending_at IS NULL AND sent_at IS NULL AND gave_up_at IS NULL
                 FOR UPDATE);
  IF v_user IS NOT NULL THEN
    UPDATE Bgg_actions SET sending_at = NOW(3), attempts = attempts + 1 WHERE id = p_id;
    -- A new password: the breach notice (step 7.3) no longer applies.
    UPDATE Users SET password = p_hash, password_breached_at = NULL WHERE id = v_user;
  END IF;
  COMMIT;
  IF v_user IS NOT NULL THEN
    SELECT a.id, a.attempts, u.name AS user_name
      FROM Bgg_actions a JOIN Users u ON u.id = a.user_id
     WHERE a.id = p_id;
  END IF;
END
