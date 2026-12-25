-- game_seats: the game page's player table, one row per seat, with only what
-- the logged-in user may see.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/seats (server/src/api/routes/game.ts)
--   (inventory: werewolf/edit_game_functions.php createPlayer_table,
--   display_player, find_Replacements)
-- Parameters: p_user_id: the logged-in user; p_game_id
-- Returns: one row per seat, by the first holder's name:
--   seat_id
--   holders           JSON [{id, name, holder_number, period, number, posts}]
--                     by holder_number: 1 signed up, 2 and on replaced in (on
--                     that day or night); posts: their posts in this game
--   mine              1 when you hold or held this seat
--   my_comment        your own comment on this seat (Players.comment, your
--                     latest holding of it), or NULL; never anyone else's
--   alias, alias_color  NULL when the game has no aliases (alias_display
--                     None), or they're private and you may not see them
--   role_name, role_type, side: NULL unless you may see the role
--   result_override, automod_role_id, mod_comment: NULL unless you may see
--                     the game's secrets
--   death_phase, death_day, need_replace, need_to_confirm
--   last_post_at      the current holder's last post in this game, or NULL
--   missing           1 when the game warns about missing players (missing_hr
--                     above 0), it is In Progress, the seat is alive, and its
--                     holder hasn't posted for that many hours (counted from
--                     the game's start when they never have)
-- Errors: none (an unknown game has no rows)
--
-- Who may see what (the old player table's rules):
--   the role (name, type, team): the game's editors; everyone once the game
--     is Finished (a sub-thread: once its main game is, when the main game's
--     roles are revealed; Todd, 2026-12-24: a sub-thread may finish early,
--     its roles stay private until then; the old page never showed them);
--     and anyone who holds or held the seat (Todd, 2026-12-24: every holder,
--     past or present; the old page skipped the middle of a chain)
--   the secrets (moderator's comment, automod role, the Won/Lost override):
--     editors, and everyone once the (main) game is Finished
--   aliases: Public: everyone; Private: as the role
-- Alive, as the old page: death_phase NULL, '' or 'Alive'. The old page also
-- warned with missing_hr 0 (always); 0 means off here.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_seats`(IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The game page''s player table, one row per seat, with only what the logged-in user may see.'
BEGIN
  DECLARE v_status varchar(20) DEFAULT perm_effective_status(p_game_id);
  DECLARE v_edit boolean DEFAULT perm_can_edit_game(p_user_id, p_game_id);
  DECLARE v_view boolean DEFAULT FALSE;
  DECLARE v_aliases varchar(10);
  DECLARE v_missing_hr int;
  DECLARE v_start datetime;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_aliases = NULL;
  SELECT g.alias_display, g.missing_hr, g.start_date,
         v_edit OR v_status = 'Finished'
    INTO v_aliases, v_missing_hr, v_start, v_view
    FROM Games g WHERE g.id = p_game_id;

  SELECT x.seat_id, x.holders, x.mine,
         IF(v_aliases = 'Public' OR (v_aliases = 'Private' AND (v_view OR x.mine)), x.player_alias, NULL) AS alias,
         IF(v_aliases = 'Public' OR (v_aliases = 'Private' AND (v_view OR x.mine)), x.alias_color, NULL) AS alias_color,
         IF(v_view OR x.mine, x.role_name, NULL) AS role_name,
         IF(v_view OR x.mine, x.role_type, NULL) AS role_type,
         IF(v_view OR x.mine, x.side, NULL) AS side,
         IF(v_view, x.result_override, NULL) AS result_override,
         IF(v_view, x.automod_role_id, NULL) AS automod_role_id,
         IF(v_view, x.mod_comment, NULL) AS mod_comment,
         x.my_comment,
         x.death_phase, x.death_day, x.need_replace, x.need_to_confirm, x.last_post_at,
         (v_missing_hr > 0 AND v_status = 'In Progress' AND COALESCE(x.death_phase, '') IN ('', 'Alive')
            AND COALESCE(x.last_post_at, v_start) + INTERVAL v_missing_hr HOUR < NOW()) AS missing
    FROM (
      SELECT s.id AS seat_id, s.player_alias, s.alias_color, s.role_name, r.type AS role_type, s.side,
             s.result_override, s.automod_role_id, s.mod_comment, s.death_phase, s.death_day,
             s.need_replace, s.need_to_confirm,
             EXISTS (SELECT 1 FROM Players me WHERE me.seat_id = s.id AND me.user_id = p_user_id) AS mine,
             (SELECT me.comment FROM Players me WHERE me.seat_id = s.id AND me.user_id = p_user_id
               ORDER BY me.holder_number DESC LIMIT 1) AS my_comment,
             (SELECT JSON_ARRAYAGG(JSON_OBJECT('id', u.id, 'name', u.name, 'holder_number', p.holder_number,
                       'period', p.period, 'number', p.number,
                       'posts', (SELECT COUNT(*) FROM Posts po WHERE po.game_id = s.game_id AND po.user_id = u.id))
                       ORDER BY p.holder_number)
                FROM Players p JOIN Users u ON u.id = p.user_id WHERE p.seat_id = s.id) AS holders,
             (SELECT MAX(po.time_stamp) FROM Posts po
               WHERE po.game_id = s.game_id
                 AND po.user_id = (SELECT p.user_id FROM Players p WHERE p.seat_id = s.id
                                    ORDER BY p.holder_number DESC LIMIT 1)) AS last_post_at,
             (SELECT u.name FROM Players p JOIN Users u ON u.id = p.user_id
               WHERE p.seat_id = s.id AND p.holder_number = 1) AS first_name
        FROM Seats s
        LEFT JOIN Roles r ON r.id = s.role_id
       WHERE s.game_id = p_game_id
    ) x
   ORDER BY x.first_name, x.seat_id;
END
