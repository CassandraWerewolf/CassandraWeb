-- password_request: send a new password to a BGG user by GeekMail, making
-- their account first if they have none (anyone with a BGG account can get a
-- password, even before their first game).
--
-- Access: guest, player, staff, admin
-- Called by: POST /api/password-request (server/src/auth/passwordRequest.ts),
--   after its limits and, for a new name, BGG's check of the name
--   (inventory: werewolf/signup.php, werewolf/admin/signup.php)
-- Parameters: p_name: the name as stored (an account's), or as BGG spells it
--   (a new one), trimmed; p_requested_by: who asked (NULL: logged out)
-- Returns: one row: id, name (the account's)
-- Errors: none
--
-- The GeekMail goes through the BGG outbox (kind password_geekmail): the
-- jobs service makes the password when it sends it (bgg_password_claim), so
-- no password is ever stored in plain text. A new account gets no password
-- until then ('none', as the old page), and the database refuses a name with
-- spaces at an end (rebuild migration 25).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `password_request`(IN p_name varchar(50), IN p_requested_by int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Send a new password to a BGG user by GeekMail, making their account first if they have none (anyone with a BGG account can get a password, even before their first game).'
BEGIN
  DECLARE v_user int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  SET v_user = (SELECT id FROM Users WHERE name = p_name ORDER BY id LIMIT 1 FOR UPDATE);
  IF v_user IS NULL THEN
    INSERT INTO Users (name, password) VALUES (p_name, 'none');
    SET v_user = LAST_INSERT_ID();
  END IF;
  CALL bgg_action_add('password_geekmail', NULL, NULL, v_user, p_requested_by);
  COMMIT;
  SELECT id, name FROM Users WHERE id = v_user;
END
