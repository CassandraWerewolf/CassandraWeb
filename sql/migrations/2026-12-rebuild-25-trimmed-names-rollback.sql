-- Rollback of rebuild migration 25: the names as they were, the deleted
-- accounts back with their moderator rows and chat places, and no check on
-- names. The triggers are off while restoring (Moderators_ai would add the
-- moderator to every room again).
ALTER TABLE Users DROP CONSTRAINT `chk_Users_name_trimmed`;
UPDATE Users u JOIN `Rebuild25_names` n ON n.id = u.id SET u.name = n.name;
INSERT INTO Users SELECT * FROM `Rebuild25_deleted_users`;
SET @skip_triggers = 1;
INSERT INTO Moderators SELECT * FROM `Rebuild25_moderators`;
INSERT INTO Chat_users SELECT * FROM `Rebuild25_chat_users`;
SET @skip_triggers = NULL;
SELECT (SELECT COUNT(*) FROM Users u JOIN `Rebuild25_names` n ON n.id = u.id AND BINARY u.name = BINARY n.name) AS `names restored`,
       (SELECT COUNT(*) FROM `Rebuild25_names`) AS `of names`;
DROP TABLE `Rebuild25_chat_users`, `Rebuild25_moderators`, `Rebuild25_deleted_users`, `Rebuild25_names`;
