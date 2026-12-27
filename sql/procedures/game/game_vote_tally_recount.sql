-- game_vote_tally_recount: a moderator asks Cassandra to read the game's
-- thread now and post the vote tally there ("Force vote tally post").
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/vote-counter/recount (inventory:
--   werewolf/vote_tally.php action=retrieve, from show_game_stats.php's
--   moderator panel)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: nothing
-- Errors: game_not_found; game_canceled; moderators_only (the game's own
--   moderators only, as the old page: not staff or admins); not_in_progress;
--   vote_counter_off; recount_wait (the last one was asked less than a minute
--   ago)
--
-- As the old page did, it sets updated_tally (the collector's "post the
-- tally" flag) and marks the thread for collection now (posts_collected_at
-- NULL: the collector's next round, within about a minute, fetches it). That
-- round scans the new posts and, with the flag still set, posts the tally
-- as Cassandra while writing to BGG is on; while it's off the flag waits. A
-- dawn found in the new posts clears the flag, as before. tally_recount_at
-- keeps it to one a minute per game (rebuild migration 48).
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_vote_tally_recount`(
    IN p_user_id int unsigned, IN p_game_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator asks Cassandra to read the game''s thread now and post the vote tally there ("Force vote tally post").'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE v_mode varchar(4);
  DECLARE v_last datetime;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 1, v_status);
  IF v_status <> 'In Progress' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_in_progress';
  END IF;
  SELECT auto_vt, tally_recount_at INTO v_mode, v_last FROM Games WHERE id = p_game_id;
  IF v_mode = 'No' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'vote_counter_off';
  END IF;
  IF v_last > NOW() - INTERVAL 1 MINUTE THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'recount_wait';
  END IF;
  UPDATE Games SET updated_tally = 1, posts_collected_at = NULL, tally_recount_at = NOW() WHERE id = p_game_id;
  -- The game page's "next tally" time changes.
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
