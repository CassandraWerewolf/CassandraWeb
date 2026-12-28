-- Rebuild migration 46: Users.password_breached_at, for the password rules of
-- step 7.3 (plan: "Password rules", Todd 2026-12-25: "Ask at login").
--
-- When a player logs in with their password, the server checks it against
-- Pwned Passwords (by range: only the first 5 characters of its SHA-1 leave
-- the server) and a list of common passwords. If it's on either, this column
-- gets the time, /api/me carries passwordBreached, and the site asks them to
-- change it. Nobody is locked out. A new password (Change Password, or a new
-- one by GeekMail) clears it; a later login that finds the password clean
-- clears it too.
--
-- New column only, NULL for everyone: nothing is checked until each player's
-- next login (the server never sees a password otherwise).
--
-- Run as root. Running it again changes nothing.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

ALTER TABLE Users
  ADD COLUMN IF NOT EXISTS `password_breached_at` datetime DEFAULT NULL
    COMMENT 'When a login found the password in a data breach or on the common-password list; NULL: not found. A new password clears it'
    AFTER `password`;
