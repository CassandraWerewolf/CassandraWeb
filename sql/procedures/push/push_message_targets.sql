-- push_message_targets: who gets a notification about one chat message, on
-- which device and of which kind; records it, and moves the sender's place
-- past the message in the same transaction (so a restart neither repeats
-- nor skips it).
--
-- Access: jobs
-- Called by: the push sender (server/src/jobs/push.ts), for each row of
--   push_events_due
--   (inventory: new in the rebuild; plan "Web Push notifications", part B)
-- Parameters: p_name (the sender's Job_cursors row), p_event_id (the
--   message's Live_events id), p_message_id
-- Returns: one row per device to notify: id (the subscription), user_id,
--   endpoint, p256dh, auth, app, notice ('mention', 'thread' or 'message'),
--   game_id, game_title, thread_id (the game's BGG thread), room_id, root_id
--   (the thread's first message; NULL in the main flow). No rows when the
--   event was handled already, the message is gone or hidden, or nobody is due.
-- Errors: none
--
-- Who: the people who may read the message now, by the same rules as every
-- read (chat_read_window: the room's members, the holder of a seat's place
-- and not a replaced one, hidden members too, the game's moderators; the
-- message inside their read window), never its poster or Cassandra, with a
-- device and the game (or its parent) not muted. For each device, the first
-- that fits of:
--   mention  the message mentions them (Chat_mentions), still unread, and
--            the device's mentions_threads switch is on
--   thread   a reply in a thread they're in (Chat_thread_reads), still
--            unread, mentions_threads on
--   message  a main-flow message still unread, nothing told about this room
--            since they last read it (Push_room_state), messages on
-- "Unread": their own read pointer (Chat_reads, or the thread's) hasn't
-- reached the message. After a main-flow notice the room is marked told, so
-- a busy room gives one notification until it's read; a mention is sent
-- even when an earlier one is unread.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_message_targets`(
    IN p_name varchar(40), IN p_event_id bigint unsigned, IN p_message_id int unsigned)
  COMMENT 'Who gets a notification about one chat message, on which device and of which kind; records it, and moves the sender''s place past the message in the same transaction (so a restart neither repeats nor skips it).'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
body: BEGIN
  DECLARE v_pos bigint unsigned DEFAULT NULL;
  DECLARE v_room int unsigned DEFAULT NULL;
  DECLARE v_root int unsigned DEFAULT NULL;
  DECLARE v_poster int unsigned DEFAULT NULL;
  DECLARE v_posted datetime DEFAULT NULL;
  DECLARE v_hidden datetime DEFAULT NULL;
  DECLARE v_game int unsigned DEFAULT NULL;
  DECLARE v_parent int unsigned DEFAULT NULL;
  DECLARE v_user int unsigned DEFAULT 0;
  DECLARE v_next int unsigned DEFAULT NULL;
  DECLARE v_g int unsigned;
  DECLARE v_readable boolean;
  DECLARE v_member boolean;
  DECLARE v_from datetime;
  DECLARE v_until datetime;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS push_people;
    DROP TEMPORARY TABLE IF EXISTS push_out;
    RESIGNAL;
  END;

  START TRANSACTION;
  SELECT c.position INTO v_pos FROM Job_cursors c WHERE c.name = p_name FOR UPDATE;
  IF v_pos IS NULL OR p_event_id IS NULL OR v_pos >= p_event_id THEN
    COMMIT;
    SELECT NULL AS id FROM DUAL WHERE FALSE;
    LEAVE body;
  END IF;
  UPDATE Job_cursors SET position = p_event_id WHERE name = p_name;

  SELECT m.room_id, m.thread_root_id, m.user_id, m.post_time, m.hidden_at
    INTO v_room, v_root, v_poster, v_posted, v_hidden
    FROM Chat_messages m WHERE m.id = p_message_id;
  IF v_room IS NULL OR v_hidden IS NOT NULL THEN
    COMMIT;
    SELECT NULL AS id FROM DUAL WHERE FALSE;
    LEAVE body;
  END IF;
  SELECT r.game_id, g.parent_game_id INTO v_game, v_parent
    FROM Chat_rooms r JOIN Games g ON g.id = r.game_id WHERE r.id = v_room;

  -- Everyone who might read it: places in the room (a seat's current holder,
  -- or a person), the game's moderators, the thread's people.
  DROP TEMPORARY TABLE IF EXISTS push_people;
  CREATE TEMPORARY TABLE push_people (user_id int unsigned NOT NULL PRIMARY KEY) ENGINE=MEMORY;
  INSERT IGNORE INTO push_people (user_id)
  SELECT h.user_id
    FROM Chat_users cu
    JOIN Players h ON h.seat_id = cu.seat_id
     AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = h.seat_id AND later.holder_number > h.holder_number)
   WHERE cu.room_id = v_room
  UNION
  SELECT cu.user_id FROM Chat_users cu WHERE cu.room_id = v_room AND cu.user_id IS NOT NULL
  UNION
  SELECT mo.user_id FROM Moderators mo WHERE mo.game_id = v_game
  UNION
  SELECT tr.user_id FROM Chat_thread_reads tr WHERE v_root IS NOT NULL AND tr.root_id = v_root;
  DELETE FROM push_people WHERE user_id IN (v_poster, 306);
  DELETE p FROM push_people p
   WHERE NOT EXISTS (SELECT 1 FROM Push_subscriptions s WHERE s.user_id = p.user_id)
      OR EXISTS (SELECT 1 FROM Push_game_mutes gm WHERE gm.user_id = p.user_id AND gm.game_id IN (v_game, v_parent));

  -- Only those who may read it now, through the same procedure as every read.
  people: LOOP
    SET v_next = NULL;
    SELECT MIN(p.user_id) INTO v_next FROM push_people p WHERE p.user_id > v_user;
    IF v_next IS NULL THEN
      LEAVE people;
    END IF;
    SET v_user = v_next;
    CALL chat_read_window(v_user, v_room, v_g, v_readable, v_member, v_from, v_until);
    IF NOT v_readable OR (v_from IS NOT NULL AND v_posted < v_from) OR (v_until IS NOT NULL AND v_posted > v_until) THEN
      DELETE FROM push_people WHERE user_id = v_user;
    END IF;
  END LOOP;

  DROP TEMPORARY TABLE IF EXISTS push_out;
  CREATE TEMPORARY TABLE push_out (
    subscription_id int unsigned NOT NULL PRIMARY KEY,
    user_id int unsigned NOT NULL,
    notice varchar(10) NULL
  ) ENGINE=MEMORY;
  INSERT INTO push_out (subscription_id, user_id, notice)
  SELECT s.id, s.user_id,
         CASE WHEN x.mention AND x.unread AND s.mentions_threads THEN 'mention'
              WHEN x.thread AND x.unread AND s.mentions_threads THEN 'thread'
              WHEN v_root IS NULL AND x.unread AND NOT x.told AND s.messages THEN 'message'
         END
    FROM (SELECT p.user_id,
                 EXISTS (SELECT 1 FROM Chat_mentions mn
                           LEFT JOIN Players h ON h.seat_id = mn.seat_id
                            AND NOT EXISTS (SELECT 1 FROM Players later
                                             WHERE later.seat_id = h.seat_id AND later.holder_number > h.holder_number)
                          WHERE mn.message_id = p_message_id AND COALESCE(mn.user_id, h.user_id) = p.user_id) AS mention,
                 (v_root IS NOT NULL
                  AND EXISTS (SELECT 1 FROM Chat_thread_reads tr WHERE tr.user_id = p.user_id AND tr.root_id = v_root)) AS thread,
                 IF(v_root IS NULL,
                    COALESCE((SELECT cr.last_read_id FROM Chat_reads cr WHERE cr.user_id = p.user_id AND cr.room_id = v_room), 0),
                    COALESCE((SELECT tr.last_read_id FROM Chat_thread_reads tr WHERE tr.user_id = p.user_id AND tr.root_id = v_root), 0))
                   < p_message_id AS unread,
                 COALESCE((SELECT st.notified_up_to FROM Push_room_state st WHERE st.user_id = p.user_id AND st.room_id = v_room), 0)
                   > COALESCE((SELECT cr.last_read_id FROM Chat_reads cr WHERE cr.user_id = p.user_id AND cr.room_id = v_room), 0) AS told
            FROM push_people p) x
    JOIN Push_subscriptions s ON s.user_id = x.user_id;
  DELETE FROM push_out WHERE notice IS NULL;

  IF v_root IS NULL THEN
    INSERT INTO Push_room_state (user_id, room_id, notified_up_to)
    SELECT DISTINCT o.user_id, v_room, p_message_id FROM push_out o
    ON DUPLICATE KEY UPDATE notified_up_to = GREATEST(notified_up_to, VALUES(notified_up_to));
  END IF;
  COMMIT;

  SELECT s.id, s.user_id, s.endpoint, s.p256dh, s.auth, s.app, o.notice,
         g.id AS game_id, g.title AS game_title, g.thread_id, v_room AS room_id, v_root AS root_id
    FROM push_out o
    JOIN Push_subscriptions s ON s.id = o.subscription_id
    JOIN Games g ON g.id = v_game
   ORDER BY s.id;
  DROP TEMPORARY TABLE push_people;
  DROP TEMPORARY TABLE push_out;
END body
