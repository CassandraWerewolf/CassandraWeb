-- staff_mail_list: who gets the site's notices to Admin and Staff by
-- GeekMail: users of level 1 (Admin) or 2 (Staff) with a BGG account that
-- isn't deleted, by name.
--
-- Access: jobs
-- Called by: the daily deleted-accounts job (server/src/jobs/deletedAccounts.ts)
-- Parameters: none
-- Returns: one row per user: id, name (their BGG name)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `staff_mail_list`()
  COMMENT 'Who gets the site''s notices to Admin and Staff by GeekMail: users of level 1 (Admin) or 2 (Staff) with a BGG account that isn''t deleted, by name.'
  READS SQL DATA
  SQL SECURITY DEFINER
BEGIN
  SELECT u.id, u.name
    FROM Users u
   WHERE u.level IN (1, 2) AND u.id <> 306 AND TRIM(u.name) <> '' AND u.bgg_deleted_at IS NULL
   ORDER BY u.name, u.id;
END
