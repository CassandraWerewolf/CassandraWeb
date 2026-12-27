-- am_catalog_role: whether a role (Roles.id) is one automod runs: the 18
-- of the role catalog (shared/src/automod/catalog.ts; a unit test keeps
-- the two lists the same).
--
-- Access: none
-- Called by: am_role_write, am_role_list_write
-- Parameters: p_role_id (a Roles.id)
-- Returns: 1 or 0
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `am_catalog_role`(p_role_id bigint)
  RETURNS tinyint
  DETERMINISTIC
  CONTAINS SQL
  SQL SECURITY DEFINER
  COMMENT 'Whether a role (Roles.id) is one automod runs: the 18 of the role catalog (shared/src/automod/catalog.ts; a unit test keeps the two lists the same).'
BEGIN
  RETURN COALESCE(p_role_id IN (2, 3, 4, 5, 6, 7, 8, 10, 13, 14, 15, 21, 22, 23, 24, 25, 26, 27), 0);
END
