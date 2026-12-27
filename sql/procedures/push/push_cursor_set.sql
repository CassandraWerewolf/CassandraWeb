-- push_cursor_set: move a reader's place in the live events forward (never back).
--
-- Access: jobs
-- Called by: the push sender (server/src/jobs/push.ts), after a batch
--   (inventory: new in the rebuild; plan "Web Push notifications", part B)
-- Parameters: p_name (the Job_cursors row), p_position (a Live_events id)
-- Returns: nothing
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `push_cursor_set`(
    IN p_name varchar(40), IN p_position bigint unsigned)
  COMMENT 'Move a reader''s place in the live events forward (never back).'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  UPDATE Job_cursors SET position = GREATEST(position, p_position)
   WHERE name = p_name AND p_position IS NOT NULL;
END
