-- am_game_create: start an automod game from a template: a new game in
-- Sign-up that Cassandra moderates.
--
-- Access: player, staff, admin
-- Called by: POST /api/automod/games (server/src/automod/games.ts;
--   inventory: werewolf/automod/new.php)
-- Parameters: p_user_id (the logged-in user); p_template_id
--   (AM_template.id); p_title (the game's name, trimmed, without the
--   "Auto-mod: " the game's title gets; 1-189 characters); p_thread_id (the
--   BGG thread the starter made, which Node has found on BGG; NULL:
--   Cassandra makes it); p_swf (1: starts when full, from today); p_start
--   (when it may start, BGG time; ignored when p_swf); p_tie_break (lhv or
--   lhlv); p_speed (Standard or Fast); p_dusk, p_dawn (Standard: the BGG
--   clock times the players chose; each deadline is one minute later, as
--   on the old site); p_day_length, p_night_length (Fast: how long a day and
--   a night last); p_weekends (1: deadlines may fall on Saturday and
--   Sunday); p_post (the thread's rules post, BBCode, written by Node: the
--   rule set filled in, the notice and the game's settings)
-- Returns: one row: id (the new game)
-- Errors: not_allowed (no logged-in user, or a blocked one);
--   am_template_not_found; am_cannot_start (not a template you may start);
--   am_template_not_ready (it has a problem that would stop it leaving
--   Edit mode); bad_title; bad_automod_game (a tie break, speed or
--   deadline that isn't right, or an empty post); thread_in_use;
--   am_limit_signup (the starter already has two automod games in Sign-up),
--   am_limit_started (5 started in the last 30 days, canceled ones too),
--   am_limit_site (20 automod games in Sign-up across the site); admins
--   (level 1) are exempt from the three limits (Todd, 2026-12-26)
--
-- One transaction: the game (Low complexity, game orders on, about 7 days,
-- the template's players and description, automod state signup, its vote
-- counter on with the tie break), Cassandra (user 306) as its only
-- moderator, who started it and when (automod_started_by, _at: rebuild
-- migration 51), and the outbox rows. Every start first locks Cassandra's
-- Users row, so two starts at once can't both pass the limits. With a thread: the rules post as a reply
-- (thread_text), then the player list (player_list). Without: a new thread
-- with the rules post as its first post (thread_create; the player list
-- follows once it is made, bgg_action_thread_made). Nothing is posted here.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_game_create`(
    IN p_user_id int unsigned, IN p_template_id int unsigned, IN p_title varchar(200), IN p_thread_id int,
    IN p_swf tinyint, IN p_start datetime, IN p_tie_break varchar(10), IN p_speed varchar(10),
    IN p_dusk time, IN p_dawn time, IN p_day_length time, IN p_night_length time, IN p_weekends tinyint,
    IN p_post mediumtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Start an automod game from a template: a new game in Sign-up that Cassandra moderates.'
BEGIN
  DECLARE v_level tinyint unsigned;
  DECLARE v_mode varchar(10);
  DECLARE v_owner, v_players, v_game, v_action int unsigned;
  DECLARE v_description mediumtext;
  DECLARE v_title varchar(200);
  DECLARE v_lock int unsigned;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  SET v_level = perm_active_level(p_user_id);
  IF v_level IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_allowed';
  END IF;
  IF p_title IS NULL OR TRIM(p_title) = '' OR CHAR_LENGTH(TRIM(p_title)) > 189 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_title';
  END IF;
  IF p_tie_break IS NULL OR p_tie_break NOT IN ('lhv', 'lhlv')
     OR p_weekends IS NULL OR p_swf IS NULL OR (p_swf = 0 AND p_start IS NULL)
     OR p_post IS NULL OR p_post NOT REGEXP '[^[:space:]]'
     OR NOT ((p_speed = 'Standard' AND p_dusk IS NOT NULL AND p_dawn IS NOT NULL AND p_dusk <> p_dawn
              AND p_dusk BETWEEN '00:00:00' AND '23:59:59' AND p_dawn BETWEEN '00:00:00' AND '23:59:59')
             OR (p_speed = 'Fast' AND p_day_length > '00:00:00' AND p_night_length > '00:00:00'))
     OR (p_thread_id IS NOT NULL AND p_thread_id <= 0) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_game';
  END IF;
  SET v_title = CONCAT('Auto-mod: ', TRIM(p_title));

  START TRANSACTION;
  -- One start at a time, so the counts below can't change under it.
  SELECT id INTO v_lock FROM Users WHERE id = 306 FOR UPDATE;
  SELECT t.mode, t.owner_id, t.num_players, t.description INTO v_mode, v_owner, v_players, v_description
    FROM AM_template t WHERE t.id = p_template_id LOCK IN SHARE MODE;
  IF v_mode IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_template_not_found';
  END IF;
  IF NOT (v_mode = 'Active' OR (v_mode = 'Test' AND (v_owner = p_user_id OR v_level = 1))) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_cannot_start';
  END IF;
  IF am_template_problem(p_template_id) IS NOT NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_template_not_ready';
  END IF;
  IF p_thread_id IS NOT NULL AND EXISTS (SELECT 1 FROM Games WHERE thread_id = p_thread_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'thread_in_use';
  END IF;
  IF v_level <> 1 THEN
    IF (SELECT COUNT(*) FROM Games WHERE automod_started_by = p_user_id AND status = 'Sign-up') >= 2 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_limit_signup';
    END IF;
    IF (SELECT COUNT(*) FROM Games
          WHERE automod_started_by = p_user_id AND automod_started_at > NOW() - INTERVAL 30 DAY) >= 5 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_limit_started';
    END IF;
    IF (SELECT COUNT(*) FROM Games WHERE automod_id IS NOT NULL AND status = 'Sign-up') >= 20 THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_limit_site';
    END IF;
  END IF;

  INSERT INTO Games (start_date, title, status, thread_id, description, swf, aprox_length, max_players, complex,
                     game_order, auto_vt, deadline_speed, lynch_time, na_deadline, day_length, night_length,
                     automod_id, automod_state, automod_weekend, automod_timestamp, automod_started_by, automod_started_at)
  VALUES (IF(p_swf, CURDATE(), p_start), v_title, 'Sign-up', p_thread_id, v_description, IF(p_swf, 'Yes', 'No'),
          7, v_players, 'Low', 'on', p_tie_break, p_speed,
          IF(p_speed = 'Standard', SEC_TO_TIME((TIME_TO_SEC(p_dusk) + 60) MOD 86400), NULL),
          IF(p_speed = 'Standard', SEC_TO_TIME((TIME_TO_SEC(p_dawn) + 60) MOD 86400), NULL),
          IF(p_speed = 'Fast', p_day_length, NULL), IF(p_speed = 'Fast', p_night_length, NULL),
          p_template_id, 'signup', IF(p_weekends, 1, NULL), NOW(), p_user_id, NOW());
  SET v_game = LAST_INSERT_ID();
  INSERT INTO Moderators (user_id, game_id) VALUES (306, v_game);
  IF p_thread_id IS NOT NULL THEN
    CALL bgg_action_add_text('thread_text', v_game, NULL, NULL, NULL, p_post, p_user_id, v_action);
    CALL bgg_action_add('player_list', v_game, NULL, NULL, p_user_id);
  ELSE
    CALL bgg_action_add_text('thread_create', v_game, NULL, NULL, v_title, p_post, p_user_id, v_action);
  END IF;
  INSERT INTO AM_game_log (game_id, step, message)
  VALUES (v_game, 'created', CONCAT('Made from ', (SELECT name FROM AM_template WHERE id = p_template_id),
                                    ' by ', (SELECT name FROM Users WHERE id = p_user_id),
                                    IF(p_thread_id IS NULL, '; Cassandra will make the thread.', '.')));
  CALL live_event_add('game', v_game, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
  SELECT v_game AS id;
END
