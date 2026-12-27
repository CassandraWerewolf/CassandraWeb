-- stale_games_tidy: the stale-game job's first steps (bin/stale_games.php
-- steps 0 and 1), before it cancels and warns.
--
-- Access: jobs
-- Called by: the daily stale-game job (server/src/jobs/staleGames.ts)
-- Parameters: none
-- Returns: one row: filled (full games given a full_since), forgotten
--   (warnings cleared)
-- Errors: none
--
-- Fill: a full starts-when-full game in Sign-up with no full_since gets now,
-- so its 30 days start counting. (The old job asked BGG when Cassandra last
-- edited the sign-up post. Every game that filled up before full_since
-- existed was filled in by the old job since 2026-12-15, and every join and
-- leave now sets it (game_full_since_update), so this is a safety net with
-- no BGG read; it can only make a game go stale later, never sooner.)
-- Forget (Todd, 2026-12-23: warnings stick): a warning (stale_notice_at) is
-- cleared when the game left Sign-up, or when its 14 days have run out and
-- it isn't stale then. A new start date clears it too (game_set_dates).
-- Players joining or leaving don't: the old job cleared it whenever the
-- game wasn't stale at a daily run, so a join and a leave on alternate days
-- kept a game from ever being canceled.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `stale_games_tidy`()
  COMMENT 'The stale-game job''s first steps (bin/stale_games.php steps 0 and 1), before it cancels and warns.'
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_filled, v_forgotten int DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  UPDATE Games SET full_since = NOW()
   WHERE status = 'Sign-up' AND swf = 'Yes' AND automod_id IS NULL AND full_since IS NULL AND game_is_full(id);
  SET v_filled = ROW_COUNT();
  UPDATE Games SET stale_notice_at = NULL
   WHERE stale_notice_at IS NOT NULL
     AND (status <> 'Sign-up'
          OR (stale_notice_at <= NOW() - INTERVAL 14 DAY AND game_stale_reason(id) IS NULL));
  SET v_forgotten = ROW_COUNT();
  COMMIT;
  SELECT v_filled AS filled, v_forgotten AS forgotten;
END
