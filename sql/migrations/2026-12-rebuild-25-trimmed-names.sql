-- Rebuild migration 25: no player name starts or ends with a space (Todd,
-- 2026-12-24: "No player's name should start or end with a space ... Please
-- trim it if possible, unless doing so creates a duplicate name").
--
-- How they got in: the old admin sign-up page and a moderator adding a player
-- by name (edit_game.php) stored the name as typed; the self sign-up page only
-- started trimming later. On the VM's copy of the data: 22 names end in spaces
-- and 1 starts with one.
--
-- 1. The originals are kept for the rollback: names in Rebuild25_names, a
--    deleted account's whole row in Rebuild25_deleted_users, its moderator
--    rows in Rebuild25_moderators and its chat places in Rebuild25_chat_users.
--    All four are dropped at cutover's end, with the other Rebuild* tables.
-- 2. A name that would clash once trimmed (the unique key compares names
--    ignoring case, accents and trailing spaces, so only a leading space can
--    clash) belongs to a duplicate account: it is deleted, with its chat
--    places (Todd, 2026-12-24). On the VM: one account that never posted,
--    played, moderated or saved a login; a moderator had added it to rooms of
--    2 Finished games (15 places; the other account didn't play those games).
--    Its moderator rows and chat places go first; every other table that
--    refers to Users refuses the delete (RESTRICT), so an account with games,
--    lines, posts, votes or orders stops the migration here, before any name
--    changes; then run the rollback and decide.
-- 3. The other names are trimmed (spaces, tabs and line breaks at either end).
--    An account whose name is empty (or only spaces) is deleted too (Todd,
--    2026-12-24: "delete the empty-name account too"), with its moderator rows
--    and chat places. On the VM: one account, moderator of a Finished game
--    (2 other moderators remain), a sub-thread and a Sign-up game (no other
--    moderator in either); 83 chat places, no lines, posts or votes. Anything
--    else referring to it stops the migration here, as above.
-- 4. A check refuses an empty name, or one with spaces at an end, from now on,
--    whatever code writes it.
--
-- Run as root on the werewolf database after migration 24. Rollback:
-- 2026-12-rebuild-25-trimmed-names-rollback.sql.

-- 1. The originals.
CREATE TABLE `Rebuild25_names` (
  `id` int unsigned NOT NULL PRIMARY KEY,
  `name` varchar(50) NOT NULL
) COMMENT='Rebuild migration 25: names before trimming, for the rollback; drop at cutover';
INSERT INTO `Rebuild25_names` (id, name)
SELECT id, name FROM Users WHERE name REGEXP '^[[:space:]]|[[:space:]]$' OR CHAR_LENGTH(name) = 0;

CREATE TABLE `Rebuild25_deleted_users` LIKE Users;
ALTER TABLE `Rebuild25_deleted_users` COMMENT='Rebuild migration 25: duplicate accounts deleted, for the rollback; drop at cutover';
INSERT INTO `Rebuild25_deleted_users`
SELECT u.* FROM Users u JOIN `Rebuild25_names` n ON n.id = u.id
 WHERE CHAR_LENGTH(REGEXP_REPLACE(u.name, '^[[:space:]]+|[[:space:]]+$', '')) = 0
    OR EXISTS (SELECT 1 FROM Users b
                WHERE b.id <> u.id AND b.name = REGEXP_REPLACE(u.name, '^[[:space:]]+|[[:space:]]+$', ''));

-- An empty-named account's moderator rows and chat places (none for a clash:
-- those accounts are unused).
CREATE TABLE `Rebuild25_moderators` LIKE Moderators;
ALTER TABLE `Rebuild25_moderators` COMMENT='Rebuild migration 25: moderator rows of deleted accounts, for the rollback; drop at cutover';
INSERT INTO `Rebuild25_moderators` SELECT m.* FROM Moderators m JOIN `Rebuild25_deleted_users` d ON d.id = m.user_id;
CREATE TABLE `Rebuild25_chat_users` LIKE Chat_users;
ALTER TABLE `Rebuild25_chat_users` COMMENT='Rebuild migration 25: chat places of deleted accounts, for the rollback; drop at cutover';
INSERT INTO `Rebuild25_chat_users` SELECT c.* FROM Chat_users c JOIN `Rebuild25_deleted_users` d ON d.id = c.user_id;

-- 2. Delete them (refused if anything else refers to one).
DELETE c FROM Chat_users c JOIN `Rebuild25_chat_users` k ON k.id = c.id;
DELETE m FROM Moderators m JOIN `Rebuild25_moderators` k ON k.user_id = m.user_id AND k.game_id = m.game_id;
DELETE u FROM Users u JOIN `Rebuild25_deleted_users` d ON d.id = u.id;

-- 3. Trim the rest.
UPDATE Users u JOIN `Rebuild25_names` n ON n.id = u.id
   SET u.name = REGEXP_REPLACE(u.name, '^[[:space:]]+|[[:space:]]+$', '');

-- 4. From now on.
ALTER TABLE Users
  ADD CONSTRAINT `chk_Users_name_trimmed` CHECK (CHAR_LENGTH(`name`) > 0 AND `name` NOT REGEXP '^[[:space:]]|[[:space:]]$');

SELECT (SELECT COUNT(*) FROM `Rebuild25_names`) AS `names with spaces at an end`,
       (SELECT COUNT(*) FROM `Rebuild25_deleted_users`) AS `accounts deleted (duplicate or empty name)`,
       (SELECT COUNT(*) FROM `Rebuild25_moderators`) AS `their moderator rows`,
       (SELECT COUNT(*) FROM `Rebuild25_chat_users`) AS `their chat places`,
       (SELECT COUNT(*) FROM Users WHERE CHAR_LENGTH(name) = 0) AS `empty names left (want 0)`,
       (SELECT COUNT(*) FROM Users WHERE name REGEXP '^[[:space:]]|[[:space:]]$') AS `left with spaces at an end (want 0)`,
       (SELECT COUNT(*) FROM Users u JOIN `Rebuild25_names` n ON n.id = u.id
         WHERE CHAR_LENGTH(u.name) = CHAR_LENGTH(n.name)) AS `kept unchanged (want 0)`;
