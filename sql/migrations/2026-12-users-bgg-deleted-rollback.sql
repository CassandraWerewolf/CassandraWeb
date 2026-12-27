-- Undoes 2026-12-users-bgg-deleted.sql. Deploy the code from before that change
-- first (the avatars job and the profile page read and write the column).
-- The dates in the column are lost; the next daily run finds the accounts again
-- once the column is back.

ALTER TABLE Users
  DROP COLUMN bgg_deleted_at;
