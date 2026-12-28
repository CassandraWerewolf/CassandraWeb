-- am_rulesets_state: every template and whether it has a rule set, for the
-- one-time rule set load at rollout.
--
-- Access: none
-- Called by: npm run automod:rulesets (server/src/db/automod-rulesets.ts),
--   as the admin connection, once at rollout (inventory:
--   werewolf/automod/rulesets/*)
-- Parameters: none
-- Returns: one row per template, by id: id, has_ruleset (1 or 0)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_rulesets_state`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Every template and whether it has a rule set, for the one-time rule set load at rollout.'
BEGIN
  SELECT t.id, t.ruleset <> '' AS has_ruleset FROM AM_template t ORDER BY t.id;
END
