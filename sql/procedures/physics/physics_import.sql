-- physics_import: add a physics setup from a JSON document (physics_export's
-- format) to a game. Nothing already there is changed or removed, except
-- the settings and schedule, which the document's replace.
--
-- Access: player, staff, admin
-- Called by: POST /api/games/:id/physics/import, POST …/physics/copy
--   (inventory: werewolf/import_physics.php, the XML import it replaces;
--   werewolf/configure_physics_functions.php import_physics)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_document: the
--   JSON (Node has checked its shape and size: at most 1 MB)
-- Returns: one row: rooms, templates, locations, exits, items (counts made)
-- Errors: game_not_found; game_canceled; not_editor; physics_setup_closed;
--   bad_import (not the format or version, a key used twice, a key that
--   names nothing in the document, a value out of range); bad_color
--
-- Each room in the document becomes a new room with every moderator of the
-- game in it, as a location's "new" room does.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `physics_import`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_document longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Add a physics setup from a JSON document (physics_export''s format) to a game. Nothing already there is changed or removed, except the settings and schedule, which the document''s replace.'
BEGIN
  DECLARE v_key bigint;
  DECLARE v_name varchar(255);
  DECLARE v_room int unsigned;
  DECLARE v_member, v_place int unsigned;
  DECLARE v_n_rooms, v_n_templates, v_n_locations, v_n_exits, v_n_items int DEFAULT 0;
  DECLARE v_done tinyint DEFAULT 0;
  DECLARE c_rooms CURSOR FOR
    SELECT j.k, j.name FROM JSON_TABLE(p_document, '$.rooms[*]' COLUMNS (k bigint PATH '$.key', name varchar(255) PATH '$.name')) j;
  DECLARE c_moderators CURSOR FOR SELECT m.user_id FROM Moderators m WHERE m.game_id = p_game_id ORDER BY m.user_id;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_done = 1;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS pi_rooms, pi_templates, pi_locations, pi_exits, pi_links, pi_items;
    RESIGNAL;
  END;

  IF p_document IS NULL OR JSON_VALID(p_document) = 0 OR JSON_TYPE(p_document) <> 'OBJECT'
     OR JSON_UNQUOTE(JSON_EXTRACT(p_document, '$.format')) <> 'cassandra-physics'
     OR JSON_EXTRACT(p_document, '$.version') <> '1' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_import';
  END IF;

  -- Each part as a table, with a column for the id it gets here.
  DROP TEMPORARY TABLE IF EXISTS pi_rooms;
  CREATE TEMPORARY TABLE pi_rooms (k bigint, name varchar(255), id int unsigned);
  DROP TEMPORARY TABLE IF EXISTS pi_templates;
  CREATE TEMPORARY TABLE pi_templates (
    n int, k bigint, name varchar(255), description mediumtext, visibility varchar(20), mobility varchar(20),
    room bigint, room_alias varchar(255), room_color varchar(20), id int unsigned);
  DROP TEMPORARY TABLE IF EXISTS pi_locations;
  CREATE TEMPORARY TABLE pi_locations (
    n int, k bigint, name varchar(255), description mediumtext, comment mediumtext, room bigint,
    visibility varchar(20), lck varchar(20), id int unsigned);
  DROP TEMPORARY TABLE IF EXISTS pi_exits;
  CREATE TEMPORARY TABLE pi_exits (
    n int, k bigint, name varchar(255), travel_text mediumtext, comment mediumtext, key_template bigint, id int unsigned);
  DROP TEMPORARY TABLE IF EXISTS pi_links;
  CREATE TEMPORARY TABLE pi_links (exit_k bigint, loc_from bigint, loc_to bigint);
  DROP TEMPORARY TABLE IF EXISTS pi_items;
  CREATE TEMPORARY TABLE pi_items (
    n int, template bigint, name varchar(255), description mediumtext, visibility varchar(20), mobility varchar(20),
    room bigint, room_alias varchar(255), room_color varchar(20), location bigint);

  INSERT INTO pi_rooms (k, name)
  SELECT j.k, j.name FROM JSON_TABLE(p_document, '$.rooms[*]' COLUMNS (k bigint PATH '$.key', name varchar(255) PATH '$.name')) j;
  INSERT INTO pi_templates (n, k, name, description, visibility, mobility, room, room_alias, room_color)
  SELECT j.n, j.k, j.name, j.description, j.visibility, j.mobility, j.room, j.room_alias, j.room_color
    FROM JSON_TABLE(p_document, '$.templates[*]' COLUMNS (
           n FOR ORDINALITY, k bigint PATH '$.key', name varchar(255) PATH '$.name', description mediumtext PATH '$.description',
           visibility varchar(20) PATH '$.visibility', mobility varchar(20) PATH '$.mobility', room bigint PATH '$.room',
           room_alias varchar(255) PATH '$.roomAlias', room_color varchar(20) PATH '$.roomColor')) j;
  INSERT INTO pi_locations (n, k, name, description, comment, room, visibility, lck)
  SELECT j.n, j.k, j.name, j.description, j.comment, j.room, j.visibility, j.lck
    FROM JSON_TABLE(p_document, '$.locations[*]' COLUMNS (
           n FOR ORDINALITY, k bigint PATH '$.key', name varchar(255) PATH '$.name', description mediumtext PATH '$.description',
           comment mediumtext PATH '$.comment', room bigint PATH '$.room', visibility varchar(20) PATH '$.visibility',
           lck varchar(20) PATH '$.lock')) j;
  INSERT INTO pi_exits (n, k, name, travel_text, comment, key_template)
  SELECT j.n, j.k, j.name, j.travel_text, j.comment, j.key_template
    FROM JSON_TABLE(p_document, '$.exits[*]' COLUMNS (
           n FOR ORDINALITY, k bigint PATH '$.key', name varchar(255) PATH '$.name', travel_text mediumtext PATH '$.travelText',
           comment mediumtext PATH '$.comment', key_template bigint PATH '$.keyTemplate')) j;
  INSERT INTO pi_links (exit_k, loc_from, loc_to)
  SELECT j.exit_k, j.loc_from, j.loc_to
    FROM JSON_TABLE(p_document, '$.exits[*]' COLUMNS (
           exit_k bigint PATH '$.key',
           NESTED PATH '$.links[*]' COLUMNS (loc_from bigint PATH '$.from', loc_to bigint PATH '$.to'))) j
   WHERE j.loc_from IS NOT NULL OR j.loc_to IS NOT NULL;
  INSERT INTO pi_items (n, template, name, description, visibility, mobility, room, room_alias, room_color, location)
  SELECT j.n, j.template, j.name, j.description, j.visibility, j.mobility, j.room, j.room_alias, j.room_color, j.location
    FROM JSON_TABLE(p_document, '$.items[*]' COLUMNS (
           n FOR ORDINALITY, template bigint PATH '$.template', name varchar(255) PATH '$.name',
           description mediumtext PATH '$.description', visibility varchar(20) PATH '$.visibility',
           mobility varchar(20) PATH '$.mobility', room bigint PATH '$.room', room_alias varchar(255) PATH '$.roomAlias',
           room_color varchar(20) PATH '$.roomColor', location bigint PATH '$.location')) j;

  -- Every key once, every reference resolves, every value in range.
  IF EXISTS (SELECT 1 FROM pi_rooms WHERE k IS NULL OR CHAR_LENGTH(COALESCE(name, '')) > 100)
     OR EXISTS (SELECT k FROM pi_rooms GROUP BY k HAVING COUNT(*) > 1)
     OR EXISTS (SELECT 1 FROM pi_templates WHERE k IS NULL) OR EXISTS (SELECT k FROM pi_templates GROUP BY k HAVING COUNT(*) > 1)
     OR EXISTS (SELECT 1 FROM pi_locations WHERE k IS NULL) OR EXISTS (SELECT k FROM pi_locations GROUP BY k HAVING COUNT(*) > 1)
     OR EXISTS (SELECT 1 FROM pi_exits WHERE k IS NULL) OR EXISTS (SELECT k FROM pi_exits GROUP BY k HAVING COUNT(*) > 1)
     OR EXISTS (SELECT 1 FROM pi_templates t WHERE (t.room IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pi_rooms r WHERE r.k = t.room))
                   OR CHAR_LENGTH(COALESCE(t.name, '')) > 100 OR CHAR_LENGTH(t.room_alias) > 50
                   OR CAST(COALESCE(t.room_alias, '') AS BINARY) = '<!-- invis -->'
                   OR COALESCE(t.visibility, 'conceal') NOT IN ('obvious', 'hide', 'conceal', 'invis')
                   OR COALESCE(t.mobility, 'nonphys') NOT IN ('fixed', 'heavy', 'mobile', 'nonphys'))
     OR EXISTS (SELECT 1 FROM pi_items t WHERE (t.room IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pi_rooms r WHERE r.k = t.room))
                   OR (t.template IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pi_templates x WHERE x.k = t.template))
                   OR (t.location IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pi_locations x WHERE x.k = t.location))
                   OR CHAR_LENGTH(COALESCE(t.name, '')) > 100 OR CHAR_LENGTH(t.room_alias) > 50
                   OR CAST(COALESCE(t.room_alias, '') AS BINARY) = '<!-- invis -->'
                   OR COALESCE(t.visibility, 'conceal') NOT IN ('obvious', 'hide', 'conceal', 'invis')
                   OR COALESCE(t.mobility, 'nonphys') NOT IN ('fixed', 'heavy', 'mobile', 'nonphys'))
     OR EXISTS (SELECT 1 FROM pi_locations l WHERE (l.room IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pi_rooms r WHERE r.k = l.room))
                   OR CHAR_LENGTH(COALESCE(l.name, '')) > 60
                   OR COALESCE(l.visibility, 'Full') NOT IN ('None', 'Search', 'Full')
                   OR COALESCE(l.lck, 'Off') NOT IN ('Off', 'On', 'Secure'))
     OR EXISTS (SELECT 1 FROM pi_exits e WHERE (e.key_template IS NOT NULL AND NOT EXISTS (SELECT 1 FROM pi_templates x WHERE x.k = e.key_template))
                   OR CHAR_LENGTH(COALESCE(e.name, '')) > 100)
     OR EXISTS (SELECT 1 FROM pi_links k WHERE NOT EXISTS (SELECT 1 FROM pi_locations x WHERE x.k = k.loc_from)
                   OR NOT EXISTS (SELECT 1 FROM pi_locations x WHERE x.k = k.loc_to))
     OR EXISTS (SELECT exit_k, loc_from FROM pi_links GROUP BY exit_k, loc_from HAVING COUNT(*) > 1)
     OR (JSON_CONTAINS_PATH(p_document, 'one', '$.settings') AND (
           JSON_TYPE(JSON_EXTRACT(p_document, '$.settings')) <> 'OBJECT'
        OR COALESCE(JSON_EXTRACT(p_document, '$.settings.moveLimit'), 'null') NOT REGEXP '^(null|[0-9]{1,3})$'
        OR COALESCE(JSON_EXTRACT(p_document, '$.settings.itemLimit'), 'null') NOT REGEXP '^(null|[0-9]{1,3})$'
        OR JSON_EXTRACT(p_document, '$.settings.moveLimit') > 255 OR JSON_EXTRACT(p_document, '$.settings.itemLimit') > 255
        OR COALESCE(JSON_UNQUOTE(JSON_EXTRACT(p_document, '$.settings.resetMoves')), 'none') NOT IN ('none', 'dawn', 'dusk')))
     OR (JSON_CONTAINS_PATH(p_document, 'one', '$.schedule') AND JSON_TYPE(JSON_EXTRACT(p_document, '$.schedule')) <> 'ARRAY')
     OR EXISTS (SELECT 1 FROM JSON_TABLE(p_document, '$.schedule[*]' COLUMNS (
                  type varchar(20) PATH '$.type', frequency varchar(20) PATH '$.frequency',
                  minute int PATH '$.minute', hour int PATH '$.hour')) j
                 WHERE j.type IS NULL OR j.type NOT IN ('item', 'movement')
                    OR j.frequency IS NULL OR j.frequency NOT IN ('7daily', '5daily', 'hourly', '2hourly', '30mins', '15mins', 'immediate')
                    OR j.minute IS NULL OR j.minute NOT BETWEEN 0 AND 59
                    OR (j.frequency IN ('7daily', '5daily') AND (j.hour IS NULL OR j.hour NOT BETWEEN 0 AND 23))
                    OR (j.frequency NOT IN ('7daily', '5daily') AND j.hour IS NOT NULL))
     OR EXISTS (SELECT j.type FROM JSON_TABLE(p_document, '$.schedule[*]' COLUMNS (type varchar(20) PATH '$.type')) j
                 GROUP BY j.type HAVING COUNT(*) > 1) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_import';
  END IF;
  IF EXISTS (SELECT 1 FROM pi_templates WHERE room_color IS NOT NULL AND CAST(room_color AS BINARY) NOT REGEXP '^#[0-9A-Fa-f]{6}$')
     OR EXISTS (SELECT 1 FROM pi_items WHERE room_color IS NOT NULL AND CAST(room_color AS BINARY) NOT REGEXP '^#[0-9A-Fa-f]{6}$') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_color';
  END IF;

  START TRANSACTION;
  CALL physics_setup_lock(p_user_id, p_game_id);

  OPEN c_rooms;
  each_room: LOOP
    SET v_done = 0;
    FETCH c_rooms INTO v_key, v_name;
    IF v_done THEN LEAVE each_room; END IF;
    INSERT INTO Chat_rooms (game_id, name, created)
    VALUES (p_game_id, COALESCE(NULLIF(TRIM(v_name), ''), 'Unnamed Chat Room'), NOW());
    SET v_room = LAST_INSERT_ID(), v_n_rooms = v_n_rooms + 1;
    UPDATE pi_rooms SET id = v_room WHERE k = v_key;
    OPEN c_moderators;
    each_moderator: LOOP
      SET v_done = 0;
      FETCH c_moderators INTO v_member;
      IF v_done THEN LEAVE each_moderator; END IF;
      CALL chat_setup_place_insert(p_game_id, v_room, NULL, v_member, NULL, 1, NULL, 0, NULL, v_place);
    END LOOP;
    CLOSE c_moderators;
    SET v_done = 0;
    CALL chat_setup_notify(p_game_id, v_room, NULL, 1);
  END LOOP;
  CLOSE c_rooms;

  -- Templates, locations, exits with their links, then items, row by row so
  -- each new id is known.
  CALL physics_import_rows(p_game_id, v_n_templates, v_n_locations, v_n_exits, v_n_items);

  IF JSON_TYPE(JSON_EXTRACT(p_document, '$.settings')) = 'OBJECT' THEN
    UPDATE Games
       SET phys_move_limit = physics_json_id(JSON_EXTRACT(p_document, '$.settings'), '$.moveLimit'),
           phys_item_limit = physics_json_id(JSON_EXTRACT(p_document, '$.settings'), '$.itemLimit'),
           phys_reset_moves = COALESCE(physics_json_text(JSON_EXTRACT(p_document, '$.settings'), '$.resetMoves'), 'none')
     WHERE id = p_game_id;
  END IF;
  IF JSON_TYPE(JSON_EXTRACT(p_document, '$.schedule')) = 'ARRAY' THEN
    DELETE FROM Physics_processing WHERE game_id = p_game_id;
    INSERT INTO Physics_processing (game_id, type, frequency, minute, hour, last_run)
    SELECT p_game_id, j.type, j.frequency, j.minute, j.hour, NOW()
      FROM JSON_TABLE(p_document, '$.schedule[*]' COLUMNS (
             type varchar(10) PATH '$.type', frequency varchar(10) PATH '$.frequency',
             minute tinyint PATH '$.minute', hour tinyint PATH '$.hour')) j;
  END IF;
  COMMIT;
  DROP TEMPORARY TABLE IF EXISTS pi_rooms, pi_templates, pi_locations, pi_exits, pi_links, pi_items;
  SELECT v_n_rooms AS rooms, v_n_templates AS templates, v_n_locations AS locations, v_n_exits AS exits, v_n_items AS items;
END
