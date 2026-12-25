-- bgg_outbox_counts: how the BGG outbox stands, for the jobs service's log.
--
-- Access: jobs
-- Called by: the jobs service's outbox loop (server/src/jobs/outbox.ts)
-- Parameters: none
-- Returns: one row: waiting (not yet sent, including those waiting to try
--   again), unknown (sent with an unknown result: for an admin), gave_up
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `bgg_outbox_counts`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'How the BGG outbox stands, for the jobs service''s log.'
BEGIN
  SELECT COALESCE(SUM(sending_at IS NULL AND sent_at IS NULL AND gave_up_at IS NULL), 0) AS waiting,
         COALESCE(SUM(sending_at IS NOT NULL AND sent_at IS NULL AND gave_up_at IS NULL), 0) AS unknown,
         COALESCE(SUM(gave_up_at IS NOT NULL), 0) AS gave_up
    FROM Bgg_actions;
END
