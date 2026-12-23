-- game_stale_reason: why a game in Sign-up is stale: 'date', 'full' or 'open';
-- NULL when it isn't stale (or isn't in Sign-up, or doesn't exist).
--
-- Access: none
-- Called by: games_signups; later the stale-game job and the mobile sign-ups
--   (inventory: werewolf/php/stale.php, which this replaces)
-- Parameters: p_game_id
-- Returns: 'date', 'full', 'open' or NULL
-- Errors: none
--
-- The rule (issues #91 and the starts-when-full follow-up). Automod games are
-- never stale. Otherwise a game in Sign-up is stale when:
--   - date: it has a start date more than 3 days ago;
--   - full: it starts when full, is full, and filled up more than 30 days ago;
--   - open: it starts when full, isn't full, and was created (its start date
--     is the day it was created) more than 365 days ago.
-- A missing date or player limit means "not stale", never NULL.

CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `game_stale_reason`(p_game_id int unsigned)
  RETURNS varchar(4)
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
BEGIN
  DECLARE v_status varchar(20);
  DECLARE v_automod_id int unsigned;
  DECLARE v_swf varchar(3);
  DECLARE v_start_date datetime;
  DECLARE v_full_since datetime;
  DECLARE v_max_players int;
  DECLARE v_players int;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_status = NULL;

  SELECT g.status, g.automod_id, g.swf, g.start_date, g.full_since, g.max_players,
         (SELECT COUNT(*) FROM Players p WHERE p.game_id = g.id)
    INTO v_status, v_automod_id, v_swf, v_start_date, v_full_since, v_max_players, v_players
    FROM Games g
   WHERE g.id = p_game_id;

  IF v_status IS NULL OR v_status <> 'Sign-up' OR v_automod_id IS NOT NULL THEN
    RETURN NULL;
  END IF;
  IF v_swf = 'No' THEN
    RETURN IF(COALESCE(DATEDIFF(NOW(), v_start_date) > 3, 0), 'date', NULL);
  END IF;
  IF COALESCE(v_players >= v_max_players, 0) THEN
    RETURN IF(COALESCE(DATEDIFF(NOW(), v_full_since) > 30, 0), 'full', NULL);
  END IF;
  RETURN IF(COALESCE(DATEDIFF(NOW(), v_start_date) > 365, 0), 'open', NULL);
END
