-- am_step_apply: save one automod step, in one transaction
-- (docs/rebuild/automod-plan.md, section 2: "How it saves").
--
-- Access: jobs
-- Called by: the jobs service's automod task (server/src/jobs/automod.ts)
-- Parameters: p_game_id (Games.id); p_state, p_day, p_wait_id: the game's
--   automod_state, day and automod_wait_action_id as the step read them;
--   p_changes: a JSON array of changes, applied in order, each an object
--   with a "kind" (the fields each kind reads are listed below)
-- Returns: one row: changes (how many were applied)
-- Errors: game_not_found (not an automod game); step_conflict (the game
--   moved on since the step read it); bad_automod_change (a kind it doesn't
--   know, a seat of another game, or a room that isn't there)
--
-- The kinds:
--   state {name}                  Games.automod_state
--   deadline {at}                 automod_nextdeadline ('YYYY-MM-DD HH:MM:SS', Central; null: none)
--   phase_at {at}                 automod_phase_change
--   made_at                       automod_timestamp = now (each dawn)
--   start                         In Progress, Night 0, phase change now
--   finish {name}                 Finished, with the winner (Good or Evil)
--   cancel                        Canceled; the thread is told (outbox game_canceled)
--   seat_setup {seat, amRole, role, side, targets, actions, group, attributes, comment, lives}
--   seat_promote {seat, amRole, targets, actions, group}
--   tough {seat, lives}           Seats.tough_lives
--   lock {seat}                   the seat's game actions are locked
--   need_replace {seat}           and the thread is asked for a replacement (outbox)
--   ask_confirm {seat, subject, text}   need_to_confirm, and a GeekMail to the holder
--   seat_remove {seat}            off the sign-up list (seat_delete_rows); the list post is edited
--   mod_room {seat, name}         the seat's moderator chat (skipped if it has one)
--   room {name}                   a room, with the game's moderators
--   place {room, seat}            the seat's place in a room (skipped if it has one)
--   place_lock {room, seat}       the seat's place is locked (Secure)
--   notice {room, text}           a line from Cassandra (text: safe HTML)
--   order {seat, name, target, day}   a game order (name: the action) given for the seat (target: a seat)
--   post {text, wait}             a reply in the thread (stored text); wait 1: the game waits for it
--   mail_players {subject, text}  a GeekMail to the game's players
--   outbox {name}                 player_list or vote_counter_rules
--   wait_clear                    the game waits for nothing
--   collect_now                   the collector reads the thread in its next round
--   log {step, text}              a line in AM_game_log
-- Rooms are named as am_room_id reads them ('mod:<seat>', 'name:<room>').
-- Cassandra (user 306) gives the orders and posts the notices.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_step_apply`(
    IN p_game_id int unsigned, IN p_state varchar(20), IN p_day int, IN p_wait_id int unsigned, IN p_changes longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Save one automod step, in one transaction (docs/rebuild/automod-plan.md, section 2: "How it saves").'
BEGIN
  DECLARE v_state varchar(20);
  DECLARE v_day int;
  DECLARE v_wait int unsigned;
  DECLARE v_found tinyint DEFAULT 0;
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE v_count int unsigned DEFAULT 0;
  DECLARE v_kind, v_side, v_targets, v_group, v_attributes, v_name, v_at, v_room_key, v_subject, v_step varchar(255);
  DECLARE v_text, v_actions, v_comment longtext;
  DECLARE v_seat, v_am_role, v_role, v_lives, v_target, v_order_day, v_wait_flag bigint;
  DECLARE v_room, v_place, v_id int unsigned;
  DECLARE c_changes CURSOR FOR
    SELECT j.kind, j.seat, j.am_role, j.role, j.side, j.targets, j.actions, j.grp, j.attributes, j.comment, j.lives,
           j.name, j.at, j.room, j.text, j.subject, j.target, j.day, j.wait, j.step
      FROM JSON_TABLE(p_changes, '$[*]' COLUMNS (
             n FOR ORDINALITY,
             kind varchar(255) PATH '$.kind', seat bigint PATH '$.seat', am_role bigint PATH '$.amRole',
             role bigint PATH '$.role', side varchar(255) PATH '$.side', targets varchar(255) PATH '$.targets',
             actions longtext PATH '$.actions', grp varchar(255) PATH '$.group', attributes varchar(255) PATH '$.attributes',
             comment longtext PATH '$.comment', lives bigint PATH '$.lives', name varchar(255) PATH '$.name',
             at varchar(255) PATH '$.at', room varchar(255) PATH '$.room', text longtext PATH '$.text',
             subject varchar(255) PATH '$.subject', target bigint PATH '$.target', day bigint PATH '$.day',
             wait bigint PATH '$.wait', step varchar(255) PATH '$.step')) j
     ORDER BY j.n;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  IF p_changes IS NULL OR JSON_VALID(p_changes) = 0 OR JSON_TYPE(p_changes) <> 'ARRAY' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_change';
  END IF;

  START TRANSACTION;
  SELECT automod_state, day, automod_wait_action_id, 1 INTO v_state, v_day, v_wait, v_found
    FROM Games WHERE id = p_game_id AND automod_state IS NOT NULL FOR UPDATE;
  IF NOT v_found THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF NOT (v_state <=> p_state AND v_day <=> p_day AND v_wait <=> p_wait_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'step_conflict';
  END IF;

  OPEN c_changes;
  each_change: LOOP
    SET v_done = 0;
    FETCH c_changes INTO v_kind, v_seat, v_am_role, v_role, v_side, v_targets, v_actions, v_group, v_attributes, v_comment, v_lives,
                         v_name, v_at, v_room_key, v_text, v_subject, v_target, v_order_day, v_wait_flag, v_step;
    IF v_done THEN LEAVE each_change; END IF;
    SET v_count = v_count + 1;
    IF (v_seat IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Seats WHERE id = v_seat AND game_id = p_game_id))
       OR (v_target IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Seats WHERE id = v_target AND game_id = p_game_id)) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_change';
    END IF;

    CASE v_kind
      WHEN 'state' THEN
        UPDATE Games SET automod_state = v_name WHERE id = p_game_id;
      WHEN 'deadline' THEN
        UPDATE Games SET automod_nextdeadline = v_at WHERE id = p_game_id;
      WHEN 'phase_at' THEN
        UPDATE Games SET automod_phase_change = v_at WHERE id = p_game_id;
      WHEN 'made_at' THEN
        UPDATE Games SET automod_timestamp = NOW() WHERE id = p_game_id;
      WHEN 'start' THEN
        UPDATE Games SET status = 'In Progress', phase = 'night', day = 0, automod_phase_change = NOW()
         WHERE id = p_game_id;
      WHEN 'finish' THEN
        UPDATE Games SET status = 'Finished', winner = COALESCE(v_name, ''), end_date = COALESCE(end_date, NOW()),
                         automod_nextdeadline = NULL
         WHERE id = p_game_id;
      WHEN 'cancel' THEN
        UPDATE Games SET status = 'Canceled', automod_nextdeadline = NULL WHERE id = p_game_id;
        CALL bgg_action_add('game_canceled', p_game_id, NULL, NULL, NULL);
      WHEN 'seat_setup' THEN
        UPDATE Seats
           SET automod_role_id = v_am_role, role_id = v_role, side = v_side, game_action = v_targets,
               ga_desc = NULLIF(v_actions, ''), ga_group = v_group, automod_attributes = NULLIF(v_attributes, ''),
               mod_comment = NULLIF(v_comment, ''), tough_lives = COALESCE(v_lives, 0), automod_promoted_id = NULL
         WHERE id = v_seat;
      WHEN 'seat_promote' THEN
        UPDATE Seats SET automod_promoted_id = v_am_role, game_action = v_targets, ga_desc = NULLIF(v_actions, ''), ga_group = v_group
         WHERE id = v_seat;
      WHEN 'tough' THEN
        UPDATE Seats SET tough_lives = v_lives WHERE id = v_seat;
      WHEN 'lock' THEN
        UPDATE Seats SET ga_lock = 1 WHERE id = v_seat;
      WHEN 'need_replace' THEN
        IF (SELECT need_replace FROM Seats WHERE id = v_seat) IS NULL THEN
          UPDATE Seats SET need_replace = 1 WHERE id = v_seat;
          CALL bgg_action_add('thread_replacement_wanted', p_game_id, v_seat, am_seat_holder(v_seat), NULL);
        END IF;
      WHEN 'ask_confirm' THEN
        UPDATE Seats SET need_to_confirm = 1, signup_checked_at = NOW() WHERE id = v_seat;
        CALL bgg_action_add_text('mail_user_text', p_game_id, v_seat, am_seat_holder(v_seat), v_subject, v_text, NULL, v_id);
      WHEN 'seat_remove' THEN
        CALL seat_delete_rows(v_seat);
        CALL game_full_since_update(p_game_id);
        CALL bgg_action_add('player_list', p_game_id, NULL, NULL, NULL);
      WHEN 'mod_room' THEN
        IF (SELECT modchat_id FROM Seats WHERE id = v_seat) IS NULL THEN
          CALL chat_room_insert(p_game_id, LEFT(v_name, 100), NULL, v_room);
          CALL chat_setup_place_insert(p_game_id, v_room, v_seat, NULL, NULL, 1, NULL, 0, NULL, v_place);
          CALL am_room_moderators(p_game_id, v_room);
          UPDATE Seats SET modchat_id = v_room WHERE id = v_seat;
        END IF;
      WHEN 'room' THEN
        CALL chat_room_insert(p_game_id, LEFT(v_name, 100), NULL, v_room);
        CALL am_room_moderators(p_game_id, v_room);
      WHEN 'place' THEN
        SET v_room = am_room_id(p_game_id, v_room_key);
        IF v_room IS NULL OR v_seat IS NULL THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_change';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM Chat_users WHERE room_id = v_room AND seat_id = v_seat) THEN
          CALL chat_setup_place_insert(p_game_id, v_room, v_seat, NULL, NULL, 1, NULL, 0, NULL, v_place);
        END IF;
      WHEN 'place_lock' THEN
        UPDATE Chat_users SET `lock` = 'Secure' WHERE room_id = am_room_id(p_game_id, v_room_key) AND seat_id = v_seat;
      WHEN 'notice' THEN
        SET v_room = am_room_id(p_game_id, v_room_key);
        IF v_room IS NULL THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_change';
        END IF;
        CALL physics_notice(p_game_id, v_room, v_text);
      WHEN 'order' THEN
        INSERT INTO Game_orders (user_id, seat_id, game_id, `desc`, target_id, user_text, day)
        VALUES (306, v_seat, p_game_id, v_name, am_seat_holder(v_target), '', v_order_day);
      WHEN 'post' THEN
        CALL bgg_action_add_text('thread_text', p_game_id, NULL, NULL, NULL, v_text, NULL, v_id);
        IF COALESCE(v_wait_flag, 0) THEN
          UPDATE Games SET automod_wait_action_id = v_id WHERE id = p_game_id;
        END IF;
      WHEN 'mail_players' THEN
        CALL bgg_action_add_text('mail_players_text', p_game_id, NULL, NULL, v_subject, v_text, NULL, v_id);
      WHEN 'outbox' THEN
        IF v_name IS NULL OR v_name NOT IN ('player_list', 'vote_counter_rules') THEN
          SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_change';
        END IF;
        CALL bgg_action_add(v_name, p_game_id, NULL, NULL, NULL);
      WHEN 'wait_clear' THEN
        UPDATE Games SET automod_wait_action_id = NULL WHERE id = p_game_id;
      WHEN 'collect_now' THEN
        UPDATE Games SET posts_collected_at = NULL WHERE id = p_game_id;
      WHEN 'log' THEN
        INSERT INTO AM_game_log (game_id, step, message) VALUES (p_game_id, LEFT(COALESCE(v_step, ''), 30), LEFT(COALESCE(v_text, ''), 1000));
      ELSE
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_change';
    END CASE;
  END LOOP;
  CLOSE c_changes;

  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
  SELECT v_count AS changes;
END
