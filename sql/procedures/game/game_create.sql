-- game_create: a player starts a new game in Sign-up, with themselves as its
-- moderator.
--
-- Access: player, staff, admin
-- Called by: POST /api/games (inventory: werewolf/create_a_game.php)
-- Parameters: p_user_id (the logged-in user); p_title (trimmed, 1-200);
--   p_thread_id (the BGG sign-up thread, which Node has found on BGG);
--   p_description (cleaned HTML, or NULL); p_swf (1: starts when full, and
--   the start date is today); p_start (BGG time; ignored when p_swf);
--   p_approx_length (days, or NULL); p_max_players (or NULL: no limit);
--   p_complex; p_speed ('Standard' or 'Fast'); p_dusk, p_dawn (BGG clock
--   times, Standard); p_day_length, p_night_length (Fast)
-- Returns: one row: id
-- Errors: not_allowed (blocked); bad_title; thread_in_use (another game has
--   that thread)
--
-- Cassandra's player-list post in the thread is recorded in Bgg_actions
-- (player_list) and made by the jobs service, which stores its id in
-- Games.player_list_id. The old page posted first and refused the game when
-- that failed, and added the creator as moderator of game 0 when the insert
-- failed (an old bug); here both rows go in one transaction.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_create`(
    IN p_user_id int unsigned, IN p_title varchar(200), IN p_thread_id int, IN p_description mediumtext,
    IN p_swf tinyint, IN p_start datetime, IN p_approx_length int, IN p_max_players int,
    IN p_complex varchar(10), IN p_speed varchar(10), IN p_dusk time, IN p_dawn time,
    IN p_day_length time, IN p_night_length time)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A player starts a new game in Sign-up, with themselves as its moderator.'
BEGIN
  DECLARE v_id int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF perm_active_level(p_user_id) IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF p_title IS NULL OR TRIM(p_title) = '' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_title';
  END IF;

  START TRANSACTION;
  IF EXISTS (SELECT 1 FROM Games WHERE thread_id = p_thread_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'thread_in_use';
  END IF;
  INSERT INTO Games (start_date, title, status, thread_id, description, swf, aprox_length, max_players, complex,
                     deadline_speed, lynch_time, na_deadline, day_length, night_length)
  VALUES (IF(p_swf, CURDATE(), p_start), TRIM(p_title), 'Sign-up', p_thread_id, p_description, IF(p_swf, 'Yes', 'No'),
          p_approx_length, p_max_players, p_complex, p_speed, p_dusk, p_dawn, p_day_length, p_night_length);
  SET v_id = LAST_INSERT_ID();
  INSERT INTO Moderators (user_id, game_id) VALUES (p_user_id, v_id);
  CALL bgg_action_add('player_list', v_id, NULL, NULL, p_user_id);
  CALL live_event_add('game', v_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
  SELECT v_id AS id;
END
