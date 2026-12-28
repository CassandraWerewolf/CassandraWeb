-- push_reminder_targets: the devices to remind that a game's phase ends in
-- an hour, recording each player's reminder so it goes once per game, day
-- and phase (a moved deadline or a clock change never sends a second).
--
-- Access: jobs
-- Called by: the push sender (server/src/jobs/push.ts), when a watched game
--   (push_deadline_games) is an hour from its deadline
--   (inventory: new in the rebuild; plan "Web Push notifications", part B)
-- Parameters: p_game_id; p_day and p_phase ('day': the dusk reminder,
--   'night': the dawn one): the game's day and phase the deadline belongs
--   to; nothing is sent if the game has moved on since
-- Returns: one row per device: id, user_id, endpoint, p256dh, auth, app,
--   game_id, game_title, thread_id. No rows: nobody due, or already reminded.
-- Errors: none
--
-- Every living player (the current holder of a living seat, not blocked,
-- not Cassandra) gets the same words, so a reminder never shows who has a
-- night action; only devices with that phase's switch on, games not muted.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_reminder_targets`(
    IN p_game_id int unsigned, IN p_day int, IN p_phase varchar(5))
  COMMENT 'The devices to remind that a game''s phase ends in an hour, recording each player''s reminder so it goes once per game, day and phase (a moved deadline or a clock change never sends a second).'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
body: BEGIN
  DECLARE v_phase varchar(5) DEFAULT NULL;
  DECLARE v_day int DEFAULT NULL;
  DECLARE v_parent int unsigned DEFAULT NULL;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS push_people;
    RESIGNAL;
  END;

  START TRANSACTION;
  SELECT g.phase, g.`day`, g.parent_game_id INTO v_phase, v_day, v_parent
    FROM Games g WHERE g.id = p_game_id FOR UPDATE;
  IF v_phase IS NULL OR NOT (v_phase <=> p_phase) OR NOT (v_day <=> p_day) THEN
    COMMIT;
    SELECT NULL AS id FROM DUAL WHERE FALSE;
    LEAVE body;
  END IF;

  DROP TEMPORARY TABLE IF EXISTS push_people;
  CREATE TEMPORARY TABLE push_people (user_id int unsigned NOT NULL PRIMARY KEY) ENGINE=MEMORY;
  INSERT IGNORE INTO push_people (user_id)
  SELECT p.user_id
    FROM Players p
    JOIN Seats s ON s.id = p.seat_id
   WHERE p.game_id = p_game_id
     AND COALESCE(s.death_phase, '') IN ('', 'Alive')
     AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)
     AND p.user_id <> 306
     AND perm_active_level(p.user_id) IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM Push_game_mutes gm WHERE gm.user_id = p.user_id AND gm.game_id IN (p_game_id, v_parent))
     AND NOT EXISTS (SELECT 1 FROM Push_reminders r
                      WHERE r.user_id = p.user_id AND r.game_id = p_game_id AND r.`day` = p_day AND r.phase = p_phase)
     AND EXISTS (SELECT 1 FROM Push_subscriptions ps
                  WHERE ps.user_id = p.user_id AND IF(p_phase = 'day', ps.dusk, ps.dawn) = 1);
  INSERT INTO Push_reminders (user_id, game_id, `day`, phase)
  SELECT pp.user_id, p_game_id, p_day, p_phase FROM push_people pp;
  COMMIT;

  SELECT s.id, s.user_id, s.endpoint, s.p256dh, s.auth, s.app, g.id AS game_id, g.title AS game_title, g.thread_id
    FROM push_people pp
    JOIN Push_subscriptions s ON s.user_id = pp.user_id AND IF(p_phase = 'day', s.dusk, s.dawn) = 1
    JOIN Games g ON g.id = p_game_id
   ORDER BY s.id;
  DROP TEMPORARY TABLE push_people;
END body
