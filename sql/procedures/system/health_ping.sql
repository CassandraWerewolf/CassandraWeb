-- health_ping: the API's health check: the database answers, and the account
-- calling it can log in and run a procedure.
--
-- Access: guest, player, staff, admin, jobs
-- Called by: GET /api/health
-- Parameters: none
-- Returns: one row: db_time (datetime, the database's NOW(), US Central)
-- Errors: none

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `health_ping`()
  CONTAINS SQL
  SQL SECURITY DEFINER
  COMMENT 'The API''s health check: the database answers, and the account calling it can log in and run a procedure.'
BEGIN
  SELECT NOW() AS db_time;
END
