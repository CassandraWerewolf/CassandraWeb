-- game_edit_view: everything the moderator's edit forms show, for the game's
-- editors.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/edit (inventory: werewolf/edit_game_functions.php,
--   the e_* forms)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: one row: id, title, status, parent_game_id, thread_id, phase, day,
--   start_date, end_date, swf, aprox_length, max_players, complex,
--   description, deadline_speed, lynch_time, na_deadline, day_length,
--   night_length, winner (NULL when not set), alias_display, vote_by_alias,
--   phys_by_alias, missing_hr, dawn_chat_reset, auto_vt, allow_nightfall,
--   allow_nolynch, moderators (JSON [{id, name}] by name), is_moderator,
--   can_close
-- Errors: game_not_found; game_canceled; not_editor
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_edit_view`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Everything the moderator''s edit forms show, for the game''s editors.'
BEGIN
  DECLARE v_status varchar(20);
  SET v_status = (SELECT status FROM Games WHERE id = p_game_id);
  IF v_status IS NULL THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF v_status = 'Canceled' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_canceled';
  END IF;
  IF NOT perm_can_edit_game(p_user_id, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_editor';
  END IF;
  SELECT g.id, g.title, g.status, g.parent_game_id, g.thread_id, g.phase, g.day, g.start_date, g.end_date, g.swf,
         g.aprox_length, g.max_players, g.complex, g.description, g.deadline_speed, g.lynch_time, g.na_deadline,
         g.day_length, g.night_length, NULLIF(g.winner, '') AS winner, g.alias_display, g.vote_by_alias,
         g.phys_by_alias, g.missing_hr, g.dawn_chat_reset, g.auto_vt, g.allow_nightfall, g.allow_nolynch,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', u.id, 'name', u.name) ORDER BY u.name, u.id)
            FROM Moderators m JOIN Users u ON u.id = m.user_id WHERE m.game_id = g.id) AS moderators,
         perm_active_level(p_user_id) IS NOT NULL AND perm_is_moderator(p_user_id, g.id) AS is_moderator,
         perm_can_close_game(p_user_id, g.id) AS can_close
    FROM Games g
   WHERE g.id = p_game_id;
END
