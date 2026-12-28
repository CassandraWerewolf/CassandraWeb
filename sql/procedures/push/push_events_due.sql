-- push_events_due: the new chat messages the push sender may look at now:
-- 'message' live events at least 2 minutes old, after its saved place.
--
-- Access: jobs
-- Called by: the push sender (server/src/jobs/push.ts), every 15 seconds
--   (inventory: new in the rebuild; plan "Web Push notifications", part B)
-- Parameters: p_name: the reader's Job_cursors row ('push'); made on the
--   first call at the newest event, so the past day isn't sent
-- Returns: one row per message event, oldest first (at most 200): event_id,
--   message_id, scan_to; then one row with event_id and message_id NULL.
--   scan_to (the same in every row; NULL: nothing new) is the last event the
--   sender has seen once it has handled these: push_cursor_set moves there.
--   No rows: p_name is NULL.
-- Errors: none
--
-- The 2-minute wait is the event's age (Live_events.created_at): a message
-- read within 2 minutes, in an open tab, never makes a notification.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_events_due`(IN p_name varchar(40))
  COMMENT 'The new chat messages the push sender may look at now: ''message'' live events at least 2 minutes old, after its saved place.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
body: BEGIN
  DECLARE v_pos bigint unsigned DEFAULT NULL;
  DECLARE v_to bigint unsigned DEFAULT NULL;
  DECLARE v_limit bigint unsigned DEFAULT NULL;
  DECLARE v_cut datetime(3) DEFAULT NOW(3) - INTERVAL 2 MINUTE;
  DECLARE CONTINUE HANDLER FOR NOT FOUND BEGIN END;

  IF p_name IS NULL THEN
    LEAVE body;
  END IF;
  INSERT IGNORE INTO Job_cursors (name, position) SELECT p_name, COALESCE(MAX(e.id), 0) FROM Live_events e;
  SELECT c.position INTO v_pos FROM Job_cursors c WHERE c.name = p_name;
  SELECT MAX(e.id) INTO v_to FROM Live_events e WHERE e.id > v_pos AND e.created_at <= v_cut;
  SELECT e.id INTO v_limit FROM Live_events e
   WHERE e.id > v_pos AND e.id <= v_to AND e.kind = 'message'
   ORDER BY e.id LIMIT 1 OFFSET 199;
  SET v_to = COALESCE(v_limit, v_to);

  SELECT x.event_id, x.message_id, v_to AS scan_to
    FROM (SELECT e.id AS event_id, e.message_id
            FROM Live_events e
           WHERE e.id > v_pos AND e.id <= v_to AND e.kind = 'message'
          UNION ALL
          SELECT NULL, NULL FROM DUAL WHERE v_to IS NOT NULL) x
   ORDER BY x.event_id IS NULL, x.event_id;
END body
