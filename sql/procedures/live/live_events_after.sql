-- live_events_after: the live events after a given one, for the API's live
-- loop.
--
-- Access: live
-- Called by: server/src/live/outbox.ts (the loop that feeds GET /api/live)
-- Parameters: p_after: the last event already handled (NULL: answer only the
--   newest event, to start from); p_limit: at most this many (NULL or 0: 500; never more than 500)
-- Returns: one row per event, by id: id, kind, game_id, room_id, root_id,
--   message_id, order_id, seat_id, user_id (see Live_events)
-- Errors: out_of_range (p_after is older than the oldest event kept, so some
--   may be missing, or newer than the newest, as after restoring a backup):
--   the stream sends "reset" and the page reloads everything
--
-- Lists every room's activity, unfiltered (ids only), so only cassy_live may
-- run it, and cassy_live may run nothing else (Todd, 2026-12-23). The trim
-- always keeps the newest row, so the oldest and newest are always known.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `live_events_after`(IN p_after bigint unsigned, IN p_limit int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The live events after a given one, for the API''s live loop.'
BEGIN
  DECLARE v_oldest bigint unsigned;
  DECLARE v_newest bigint unsigned;
  -- LIMIT takes only a variable here; at most 500 a page.
  DECLARE v_limit int unsigned DEFAULT LEAST(COALESCE(NULLIF(p_limit, 0), 500), 500);

  IF p_after IS NULL THEN
    SELECT e.id, e.kind, e.game_id, e.room_id, e.root_id, e.message_id, e.order_id, e.seat_id, e.user_id
      FROM Live_events e ORDER BY e.id DESC LIMIT 1;
  ELSE
    SELECT MIN(id), MAX(id) INTO v_oldest, v_newest FROM Live_events;
    IF (v_oldest IS NOT NULL AND p_after + 1 < v_oldest) OR p_after > COALESCE(v_newest, 0) THEN
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'out_of_range';
    END IF;
    SELECT e.id, e.kind, e.game_id, e.room_id, e.root_id, e.message_id, e.order_id, e.seat_id, e.user_id
      FROM Live_events e
     WHERE e.id > p_after
     ORDER BY e.id
     LIMIT v_limit;
  END IF;
END
