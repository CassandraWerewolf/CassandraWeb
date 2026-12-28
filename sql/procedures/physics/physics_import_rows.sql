-- physics_import_rows: physics_import's second half: the document's
-- templates, locations, exits (with links) and items, from its temporary
-- tables (pi_*), row by row so each new id is recorded for the parts that
-- refer to it.
--
-- Access: none
-- Called by: physics_import, inside its transaction, after the rooms
-- Parameters: p_game_id; OUT p_templates, p_locations, p_exits, p_items
-- Returns: the OUT counts of templates, locations, exits and items made
-- Errors: none of its own
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_import_rows`(
    IN p_game_id int unsigned, OUT p_templates int, OUT p_locations int, OUT p_exits int, OUT p_items int)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'physics_import''s second half: the document''s templates, locations, exits (with links) and items, from its temporary tables (pi_*), row by row so each new id is recorded for the parts that refer to it.'
BEGIN
  DECLARE v_n int;
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE c_templates CURSOR FOR SELECT n FROM pi_templates ORDER BY n;
  DECLARE c_locations CURSOR FOR SELECT n FROM pi_locations ORDER BY n;
  DECLARE c_exits CURSOR FOR SELECT n FROM pi_exits ORDER BY n;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;

  SET p_templates = 0, p_locations = 0, p_exits = 0, p_items = 0;

  OPEN c_templates;
  each_template: LOOP
    SET v_done = 0;
    FETCH c_templates INTO v_n;
    IF v_done THEN LEAVE each_template; END IF;
    INSERT INTO Item_templates (game_id, name, description, visibility, mobility, room_id, room_alias, room_color)
    SELECT p_game_id, COALESCE(NULLIF(TRIM(t.name), ''), 'Unnamed Item'), NULLIF(t.description, ''),
           COALESCE(t.visibility, 'conceal'), COALESCE(t.mobility, 'nonphys'),
           (SELECT r.id FROM pi_rooms r WHERE r.k = t.room), NULLIF(TRIM(t.room_alias), ''), t.room_color
      FROM pi_templates t WHERE t.n = v_n;
    UPDATE pi_templates SET id = LAST_INSERT_ID() WHERE n = v_n;
    SET p_templates = p_templates + 1;
  END LOOP;
  CLOSE c_templates;

  OPEN c_locations;
  each_location: LOOP
    SET v_done = 0;
    FETCH c_locations INTO v_n;
    IF v_done THEN LEAVE each_location; END IF;
    INSERT INTO Locations (game_id, name, description, comment, room_id, visibility, `lock`, created)
    SELECT p_game_id, COALESCE(NULLIF(TRIM(l.name), ''), 'Unnamed Location'), NULLIF(l.description, ''),
           NULLIF(l.comment, ''), (SELECT r.id FROM pi_rooms r WHERE r.k = l.room),
           COALESCE(l.visibility, 'Full'), COALESCE(l.lck, 'Off'), NOW()
      FROM pi_locations l WHERE l.n = v_n;
    UPDATE pi_locations SET id = LAST_INSERT_ID() WHERE n = v_n;
    SET p_locations = p_locations + 1;
  END LOOP;
  CLOSE c_locations;

  OPEN c_exits;
  each_exit: LOOP
    SET v_done = 0;
    FETCH c_exits INTO v_n;
    IF v_done THEN LEAVE each_exit; END IF;
    INSERT INTO Exits (game_id, name, travel_text, comment, template_id, created)
    SELECT p_game_id, COALESCE(NULLIF(TRIM(e.name), ''), 'Out'), NULLIF(e.travel_text, ''), NULLIF(e.comment, ''),
           (SELECT t.id FROM pi_templates t WHERE t.k = e.key_template), NOW()
      FROM pi_exits e WHERE e.n = v_n;
    UPDATE pi_exits SET id = LAST_INSERT_ID() WHERE n = v_n;
    SET p_exits = p_exits + 1;
  END LOOP;
  CLOSE c_exits;

  INSERT INTO Loc_exits (loc_from_id, loc_to_id, exit_id)
  SELECT lf.id, lt.id, e.id
    FROM pi_links k
    JOIN pi_exits e ON e.k = k.exit_k
    JOIN pi_locations lf ON lf.k = k.loc_from
    JOIN pi_locations lt ON lt.k = k.loc_to;

  INSERT INTO Items (game_id, template_id, name, description, visibility, mobility, room_id, room_alias, room_color, loc_id, created)
  SELECT p_game_id, (SELECT t.id FROM pi_templates t WHERE t.k = i.template),
         COALESCE(NULLIF(TRIM(i.name), ''), 'Unnamed Item'), NULLIF(i.description, ''),
         COALESCE(i.visibility, 'conceal'), COALESCE(i.mobility, 'nonphys'),
         (SELECT r.id FROM pi_rooms r WHERE r.k = i.room), NULLIF(TRIM(i.room_alias), ''), i.room_color,
         (SELECT l.id FROM pi_locations l WHERE l.k = i.location), NOW()
    FROM pi_items i ORDER BY i.n;
  SET p_items = ROW_COUNT();
END
