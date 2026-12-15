-- Issue #91: a "Canceled" status, so moderators can cancel a game in
-- sign-up instead of moving its start date into the past.
--
-- Adds 'Canceled' to the end of Games.status; the other values keep their
-- order (the edit page's status list depends on that order). Safe to run
-- before the deploy: the old code never sets or looks for 'Canceled'.
-- To undo: 2026-12-games-canceled-rollback.sql

ALTER TABLE Games
  MODIFY `status` enum('Finished','In Progress','Sign-up','Scheduled','Sub-Thread','Unknown','Canceled')
  NOT NULL DEFAULT 'In Progress';
