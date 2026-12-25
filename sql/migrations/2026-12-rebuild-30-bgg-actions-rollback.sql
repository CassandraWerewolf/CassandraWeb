-- Rollback of rebuild migration 30: drop the BGG outbox. Anything still
-- waiting in it is not sent. Drop or restore the procedures that write it
-- first (bgg_action_add and its callers: npm run db:procedures with the
-- step 5.5 files removed), or they fail on their next call.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

DROP TABLE IF EXISTS `Bgg_actions`;
