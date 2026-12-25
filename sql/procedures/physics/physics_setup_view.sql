-- physics_setup_view: a game's whole physics setup, for its editors.
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/physics (server/src/api/routes/physics.ts)
--   (inventory: werewolf/configure_physics.php, the list_* remote calls,
--   list_players_disp, list_phys_settings, list_phys_processing)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: one row; each column is JSON:
--   settings   {moveLimit, itemLimit, resetMoves, byAlias, open (setup can
--              be changed now)}
--   schedule   [{type, frequency, minute, hour, lastRun}] (lastRun in the
--              database's time, "YYYY-MM-DD HH:MM:SS")
--   locations  [{id, name, description, comment, roomId, subgameId,
--              visibility, lock}]
--   exits      [{id, name, travelText, comment, keyTemplateId, links:
--              [{from, to}]}]
--   templates  [{id, name, description, visibility, mobility, roomId,
--              roomAlias, roomColor}]
--   items      [{id, templateId, name, description, visibility, mobility,
--              roomId, roomAlias, roomColor, seatId, userId, locId}]
--   seats      [{id, name (holder now), alias, dead, locId, moves,
--              moveLimit, itemLimit, modChatId}]
--   rooms      [{id, name}] (the game's rooms, for the pickers)
--   subthreads [{id, title}] (the game's sub-threads, for locations)
--   people     [{id, name}] (the game's moderators, who may hold items)
-- Errors: game_not_found; not_editor
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_setup_view`(
    IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A game''s whole physics setup, for its editors.'
BEGIN
  IF NOT EXISTS (SELECT 1 FROM Games WHERE id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF NOT perm_can_edit_game(p_user_id, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_editor';
  END IF;

  SELECT
    (SELECT JSON_OBJECT('moveLimit', g.phys_move_limit, 'itemLimit', g.phys_item_limit, 'resetMoves', g.phys_reset_moves,
                        'byAlias', g.phys_by_alias = 'Yes',
                        'open', perm_effective_status(g.id) IN ('Sign-up', 'In Progress') AND perm_is_moderator(p_user_id, g.id))
       FROM Games g WHERE g.id = p_game_id) AS settings,
    COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('type', x.type, 'frequency', x.frequency, 'minute', x.minute, 'hour', x.hour,
                                               'lastRun', DATE_FORMAT(x.last_run, '%Y-%m-%d %H:%i:%s')) ORDER BY x.type)
                FROM Physics_processing x WHERE x.game_id = p_game_id), '[]') AS schedule,
    COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id', l.id, 'name', l.name, 'description', l.description, 'comment', l.comment,
                                               'roomId', l.room_id, 'subgameId', l.subgame_id, 'visibility', l.visibility,
                                               'lock', l.`lock`) ORDER BY l.name, l.id)
                FROM Locations l WHERE l.game_id = p_game_id), '[]') AS locations,
    COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id', e.id, 'name', e.name, 'travelText', e.travel_text, 'comment', e.comment,
                                               'keyTemplateId', e.template_id,
                                               'links', JSON_EXTRACT(COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('from', le.loc_from_id, 'to', le.loc_to_id) ORDER BY le.loc_from_id)
                                                                                FROM Loc_exits le WHERE le.exit_id = e.id), '[]'), '$'))
                                    ORDER BY e.name, e.id)
                FROM Exits e WHERE e.game_id = p_game_id), '[]') AS exits,
    COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id', t.id, 'name', t.name, 'description', t.description, 'visibility', t.visibility,
                                               'mobility', t.mobility, 'roomId', t.room_id, 'roomAlias', t.room_alias,
                                               'roomColor', t.room_color) ORDER BY t.name, t.id)
                FROM Item_templates t WHERE t.game_id = p_game_id), '[]') AS templates,
    COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id', i.id, 'templateId', i.template_id, 'name', i.name, 'description', i.description,
                                               'visibility', i.visibility, 'mobility', i.mobility, 'roomId', i.room_id,
                                               'roomAlias', i.room_alias, 'roomColor', i.room_color,
                                               'seatId', i.seat_id, 'userId', i.user_id, 'locId', i.loc_id) ORDER BY i.name, i.id)
                FROM Items i WHERE i.game_id = p_game_id), '[]') AS items,
    COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id', s.id,
                                               'name', (SELECT u.name FROM Players p JOIN Users u ON u.id = p.user_id
                                                         WHERE p.seat_id = s.id ORDER BY p.holder_number DESC LIMIT 1),
                                               'alias', NULLIF(s.player_alias, ''), 'dead', COALESCE(s.death_phase IN ('Day', 'Night'), 0) = 1,
                                               'locId', s.loc_id, 'moves', s.phys_moves, 'moveLimit', s.phys_move_limit,
                                               'itemLimit', s.phys_item_limit, 'modChatId', s.modchat_id) ORDER BY s.id)
                FROM Seats s WHERE s.game_id = p_game_id), '[]') AS seats,
    COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id', r.id, 'name', r.name) ORDER BY r.name, r.id)
                FROM Chat_rooms r WHERE r.game_id = p_game_id), '[]') AS rooms,
    COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id', g.id, 'title', g.title) ORDER BY g.id)
                FROM Games g WHERE g.parent_game_id = p_game_id), '[]') AS subthreads,
    COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('id', u.id, 'name', u.name) ORDER BY u.name)
                FROM Moderators m JOIN Users u ON u.id = m.user_id WHERE m.game_id = p_game_id), '[]') AS people;
END
