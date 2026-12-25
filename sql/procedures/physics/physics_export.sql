-- physics_export: a game's physics setup as one JSON document, to save or to
-- import into another game (and so to copy one game's world to another).
--
-- Access: player, staff, admin
-- Called by: GET /api/games/:id/physics/export, POST …/physics/copy
--   (inventory: werewolf/export_physics.php, the XML export it replaces;
--   werewolf/configure_physics_functions.php import_physics)
-- Parameters: p_user_id (the logged-in user), p_game_id
-- Returns: one row: document, a JSON object:
--   {format: "cassandra-physics", version: 1,
--    settings: {moveLimit, itemLimit, resetMoves},
--    schedule: [{type, frequency, minute, hour}],
--    rooms: [{key, name}] (the rooms the world uses),
--    templates: [{key, name, description, visibility, mobility, room,
--                 roomAlias, roomColor}],
--    locations: [{key, name, description, comment, room, visibility, lock}],
--    exits: [{key, name, travelText, comment, keyTemplate,
--             links: [{from, to}]}],
--    items: [{template, name, description, visibility, mobility, room,
--             roomAlias, roomColor, location}]}
--   Keys are this game's ids, used only to link the parts; room, template,
--   location, from, to and keyTemplate name keys. Items held by a seat or a
--   person are exported with location null (nobody): seats belong to a
--   game. Sub-threads are left out for the same reason. Links to another
--   game's room, template or location (old data) are exported as null or
--   left out, so every key in the document resolves inside it.
-- Errors: game_not_found; not_editor
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_export`(
    IN p_user_id int unsigned, IN p_game_id int unsigned)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A game''s physics setup as one JSON document, to save or to import into another game (and so to copy one game''s world to another).'
BEGIN
  IF NOT EXISTS (SELECT 1 FROM Games WHERE id = p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'game_not_found';
  END IF;
  IF NOT perm_can_edit_game(p_user_id, p_game_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'not_editor';
  END IF;

  SELECT JSON_OBJECT(
    'format', 'cassandra-physics',
    'version', 1,
    'settings', (SELECT JSON_OBJECT('moveLimit', g.phys_move_limit, 'itemLimit', g.phys_item_limit, 'resetMoves', g.phys_reset_moves)
                   FROM Games g WHERE g.id = p_game_id),
    'schedule', JSON_EXTRACT(COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('type', x.type, 'frequency', x.frequency, 'minute', x.minute, 'hour', x.hour) ORDER BY x.type)
                                         FROM Physics_processing x WHERE x.game_id = p_game_id), '[]'), '$'),
    'rooms', JSON_EXTRACT(COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('key', r.id, 'name', r.name) ORDER BY r.id)
                                      FROM Chat_rooms r
                                     WHERE r.game_id = p_game_id
                                       AND (EXISTS (SELECT 1 FROM Locations l WHERE l.game_id = p_game_id AND l.room_id = r.id)
                                         OR EXISTS (SELECT 1 FROM Item_templates t WHERE t.game_id = p_game_id AND t.room_id = r.id)
                                         OR EXISTS (SELECT 1 FROM Items i WHERE i.game_id = p_game_id AND i.room_id = r.id))), '[]'), '$'),
    'templates', JSON_EXTRACT(COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('key', t.id, 'name', t.name, 'description', t.description,
                                                   'visibility', t.visibility, 'mobility', t.mobility, 'room', (SELECT r.id FROM Chat_rooms r WHERE r.id = t.room_id AND r.game_id = p_game_id),
                                                   'roomAlias', t.room_alias, 'roomColor', t.room_color) ORDER BY t.id)
                                          FROM Item_templates t WHERE t.game_id = p_game_id), '[]'), '$'),
    'locations', JSON_EXTRACT(COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('key', l.id, 'name', l.name, 'description', l.description,
                                                   'comment', l.comment, 'room', (SELECT r.id FROM Chat_rooms r WHERE r.id = l.room_id AND r.game_id = p_game_id), 'visibility', l.visibility,
                                                   'lock', l.`lock`) ORDER BY l.id)
                                          FROM Locations l WHERE l.game_id = p_game_id), '[]'), '$'),
    'exits', JSON_EXTRACT(COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('key', e.id, 'name', e.name, 'travelText', e.travel_text,
                                               'comment', e.comment, 'keyTemplate', (SELECT t.id FROM Item_templates t WHERE t.id = e.template_id AND t.game_id = p_game_id),
                                               'links', JSON_EXTRACT(COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('from', le.loc_from_id, 'to', le.loc_to_id) ORDER BY le.loc_from_id)
                                                                                FROM Loc_exits le JOIN Locations lf ON lf.id = le.loc_from_id AND lf.game_id = p_game_id
                                                                                JOIN Locations lt ON lt.id = le.loc_to_id AND lt.game_id = p_game_id
                                                                               WHERE le.exit_id = e.id), '[]'), '$')) ORDER BY e.id)
                                      FROM Exits e WHERE e.game_id = p_game_id), '[]'), '$'),
    'items', JSON_EXTRACT(COALESCE((SELECT JSON_ARRAYAGG(JSON_OBJECT('template', (SELECT t.id FROM Item_templates t WHERE t.id = i.template_id AND t.game_id = p_game_id), 'name', i.name, 'description', i.description,
                                               'visibility', i.visibility, 'mobility', i.mobility, 'room', (SELECT r.id FROM Chat_rooms r WHERE r.id = i.room_id AND r.game_id = p_game_id),
                                               'roomAlias', i.room_alias, 'roomColor', i.room_color, 'location', (SELECT l.id FROM Locations l WHERE l.id = i.loc_id AND l.game_id = p_game_id)) ORDER BY i.id)
                                      FROM Items i WHERE i.game_id = p_game_id), '[]'), '$')
  ) AS document;
END
