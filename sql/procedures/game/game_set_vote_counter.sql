-- game_set_vote_counter: turn Cassandra's vote counter on or off, with its
-- tie-breaker and whether nightfall and no-kill votes count.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/vote-counter (inventory: werewolf/vote_tally.php
--   action=activate)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_mode ('No': off;
--   'lhv': on, longest-held vote breaks ties; 'lhlv': on, longest-held last
--   vote); p_nightfall, p_no_kill (1 or 0)
-- Returns: nothing
-- Errors: game_not_found; game_canceled; moderators_only (as the old page)
--
-- When the counter is on after this call and anything changed, Cassandra's
-- rules post in the thread (the tie-breaker and what counts) is recorded in
-- Bgg_actions (vote_counter_rules) for the jobs service. The old page posted
-- on every save.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_set_vote_counter`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_mode varchar(4), IN p_nightfall tinyint, IN p_no_kill tinyint)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Turn Cassandra''s vote counter on or off, with its tie-breaker and whether nightfall and no-kill votes count.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE v_changed tinyint DEFAULT 0;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 1, v_status);
  SELECT NOT (auto_vt <=> p_mode AND allow_nightfall <=> IF(p_nightfall, 'Yes', 'No') AND allow_nolynch <=> IF(p_no_kill, 'Yes', 'No'))
    INTO v_changed FROM Games WHERE id = p_game_id;
  UPDATE Games SET auto_vt = p_mode, allow_nightfall = IF(p_nightfall, 'Yes', 'No'), allow_nolynch = IF(p_no_kill, 'Yes', 'No')
   WHERE id = p_game_id;
  IF v_changed AND p_mode <> 'No' THEN
    CALL bgg_action_add('vote_counter_rules', p_game_id, NULL, NULL, p_user_id);
  END IF;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
