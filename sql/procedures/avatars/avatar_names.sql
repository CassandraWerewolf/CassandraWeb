-- avatar_names: every avatar file name Bio holds, for the daily sweep.
--
-- Access: jobs
-- Called by: the daily avatar job (phase 6; server/src/avatars/refresh.ts
--   sweepAvatars) (inventory: werewolf/php/avatar.php avatar_sweep)
-- Parameters: none
-- Returns: one row per name: avatar
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `avatar_names`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Every avatar file name Bio holds, for the daily sweep.'
BEGIN
  SELECT avatar FROM Bio WHERE avatar IS NOT NULL;
END
