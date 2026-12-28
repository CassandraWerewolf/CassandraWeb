-- admin_nicknames_list: the vote nicknames the vote scanner reads, for the
-- admins' page.
--
-- Access: admin
-- Called by: GET /api/admin/vote-nicknames (server/src/api/routes/admin.ts)
--   (inventory: bin/short.txt)
-- Parameters: none
-- Returns: one row per nickname, by nickname: id, nickname (lower case),
--   user_id, name
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `admin_nicknames_list`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The vote nicknames the vote scanner reads, for the admins'' page.'
BEGIN
  SELECT n.id, n.nickname, n.user_id, u.name
    FROM Vote_nicknames n JOIN Users u ON u.id = n.user_id
   ORDER BY n.nickname, n.id;
END
