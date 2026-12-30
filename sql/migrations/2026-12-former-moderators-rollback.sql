-- Undoes 2026-12-former-moderators.sql. Deploy the code from before that
-- change first (the moderator list, guests and the ways to join a game read
-- the table).
-- The record of who used to moderate each game is lost: former moderators can
-- be made guests or players again.

DROP TABLE `Former_moderators`;
