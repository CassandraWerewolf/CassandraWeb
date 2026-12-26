-- Users.bgg_deleted_at: when we found the player's BGG account deleted.
--
-- BGG's XML API answers 404 for a user name that doesn't exist. Every name in
-- Users came from a BGG account, so a 404 means that account was deleted. The
-- daily avatars job (bin/avatars.php) asked BGG about three such players every
-- day and logged an error each time. Now the first 404 sets this column, and
-- the job skips the player from then on; their last avatar is kept.
--
-- NULL (every existing row) = the account exists, as far as we know. The
-- "Refresh from BGG" button on a player's profile clears it again if BGG knows
-- the name once more.
--
-- Run once, after a backup, as root. Safe for the site's code from before this
-- change: every INSERT into Users names its columns, and nothing reads the new
-- one yet.
-- To undo: 2026-12-users-bgg-deleted-rollback.sql

ALTER TABLE Users
  ADD COLUMN bgg_deleted_at DATETIME NULL DEFAULT NULL AFTER level;
