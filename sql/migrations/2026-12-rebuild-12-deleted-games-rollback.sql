-- Undo 2026-12-rebuild-12-deleted-games.sql: every deleted row goes back
-- from its Rebuild_gone_<table> copy, and the 2 cleared player locations are
-- set again.
--
-- Run as root, with the site stopped, while the Rebuild_gone_* tables exist.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

INSERT INTO Auto_dusk          SELECT * FROM Rebuild_gone_auto_dusk;
INSERT INTO Physics_processing SELECT * FROM Rebuild_gone_physics_processing;
INSERT INTO Game_orders        SELECT * FROM Rebuild_gone_game_orders;
INSERT INTO Moderators         SELECT * FROM Rebuild_gone_moderators;
INSERT INTO Players            SELECT * FROM Rebuild_gone_players;
INSERT INTO Locations          SELECT * FROM Rebuild_gone_locations;
INSERT INTO Exits              SELECT * FROM Rebuild_gone_exits;
INSERT INTO Item_templates     SELECT * FROM Rebuild_gone_item_templates;
INSERT INTO Items              SELECT * FROM Rebuild_gone_items;
INSERT INTO Loc_exits          SELECT * FROM Rebuild_gone_loc_exits;
INSERT INTO Move_orders        SELECT * FROM Rebuild_gone_move_orders;
INSERT INTO Item_orders        SELECT * FROM Rebuild_gone_item_orders;
UPDATE Players p JOIN Rebuild_gone_player_locs g ON g.user_id = p.user_id AND g.game_id = p.game_id
   SET p.loc_id = g.loc_id, p.update_time = p.update_time;

DROP TABLE Rebuild_gone_games, Rebuild_gone_auto_dusk, Rebuild_gone_physics_processing,
           Rebuild_gone_game_orders, Rebuild_gone_moderators, Rebuild_gone_players,
           Rebuild_gone_locations, Rebuild_gone_exits, Rebuild_gone_item_templates,
           Rebuild_gone_items, Rebuild_gone_loc_exits, Rebuild_gone_move_orders,
           Rebuild_gone_item_orders, Rebuild_gone_player_locs;
