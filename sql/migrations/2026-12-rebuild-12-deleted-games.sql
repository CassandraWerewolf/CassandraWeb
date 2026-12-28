-- Rebuild migration 12: what 38 deleted games left behind.
--
-- Orphan batch 1 of the foreign-key work, approved by Todd 2026-12-23. The
-- delete-game trigger (Games_bd) only ever removed a game's moderators,
-- players, replacements, posts, votes, tally and chat rooms; its physics
-- world, game orders, auto-dusk setting and physics runs stayed, pointing at
-- a game that no longer exists. None of the 38 games has posts, votes or
-- chat rooms left, so nothing can attach these rows to a game again.
--
-- Deleted:
--   rows of the 38 games       Locations 1,182, Exits 915, Item_templates
--                              1,150, Items 2,270, Game_orders 220,
--                              Physics_processing 16, Auto_dusk 1,
--                              Moderators 2, Players 3
--   Loc_exits 2,985            location links whose location or exit is gone
--   Move_orders 195            moves through an exit that is gone (194 in
--                              7 finished games, destroyed during play) or in
--                              a deleted game
--   Item_orders 297            orders for an item that is gone (27 finished
--                              games; destroyed during play)
--   Only active orders are ever read, so no page showed the deleted orders.
--   One of the moderator rows pointed at game 5406, an id the site hasn't
--   reached (the newest is 5048): a mistyped copy of user 1716's row for game
--   5046, probably from the old crash recovery. It was the only reference to
--   a future id in the database (checked 2026-12-23).
-- Cleared: Players.loc_id for the 2 players whose location is gone.
--
-- Every deleted row is kept in a Rebuild_gone_<table> table, and the cleared
-- locations in Rebuild_gone_player_locs, for the rollback.
--
-- Rollback: 2026-12-rebuild-12-deleted-games-rollback.sql. Run as root, with
-- the site stopped, after migration 11.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

-- 1. The missing games: every game id the affected tables use that Games lacks.
CREATE TABLE Rebuild_gone_games (
  id int unsigned NOT NULL,
  PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Rebuild migration 12: deleted games whose leftover rows it removed';
INSERT INTO Rebuild_gone_games
SELECT game_id FROM (
            SELECT game_id FROM Auto_dusk      UNION SELECT game_id FROM Physics_processing
  UNION     SELECT game_id FROM Game_orders    UNION SELECT game_id FROM Moderators
  UNION     SELECT game_id FROM Players        UNION SELECT game_id FROM Locations
  UNION     SELECT game_id FROM Exits          UNION SELECT game_id FROM Item_templates
  UNION     SELECT game_id FROM Items          UNION SELECT game_id FROM Move_orders
  UNION     SELECT game_id FROM Item_orders) x
 WHERE NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = x.game_id);

-- 2. Copy every row that goes, parents before the rows that point into them.
CREATE TABLE Rebuild_gone_auto_dusk          LIKE Auto_dusk;
CREATE TABLE Rebuild_gone_physics_processing LIKE Physics_processing;
CREATE TABLE Rebuild_gone_game_orders        LIKE Game_orders;
CREATE TABLE Rebuild_gone_moderators         LIKE Moderators;
CREATE TABLE Rebuild_gone_players            LIKE Players;
CREATE TABLE Rebuild_gone_locations          LIKE Locations;
CREATE TABLE Rebuild_gone_exits              LIKE Exits;
CREATE TABLE Rebuild_gone_item_templates     LIKE Item_templates;
CREATE TABLE Rebuild_gone_items              LIKE Items;
CREATE TABLE Rebuild_gone_loc_exits          LIKE Loc_exits;
CREATE TABLE Rebuild_gone_move_orders        LIKE Move_orders;
CREATE TABLE Rebuild_gone_item_orders        LIKE Item_orders;
CREATE TABLE Rebuild_gone_player_locs (
  user_id int unsigned NOT NULL,
  game_id int unsigned NOT NULL,
  loc_id  int unsigned NOT NULL,
  PRIMARY KEY (user_id, game_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Rebuild migration 12: player locations it cleared, for the rollback';

INSERT INTO Rebuild_gone_auto_dusk          SELECT * FROM Auto_dusk          WHERE game_id IN (SELECT id FROM Rebuild_gone_games);
INSERT INTO Rebuild_gone_physics_processing SELECT * FROM Physics_processing WHERE game_id IN (SELECT id FROM Rebuild_gone_games);
INSERT INTO Rebuild_gone_game_orders        SELECT * FROM Game_orders        WHERE game_id IN (SELECT id FROM Rebuild_gone_games);
INSERT INTO Rebuild_gone_moderators         SELECT * FROM Moderators         WHERE game_id IN (SELECT id FROM Rebuild_gone_games);
INSERT INTO Rebuild_gone_players            SELECT * FROM Players            WHERE game_id IN (SELECT id FROM Rebuild_gone_games);
INSERT INTO Rebuild_gone_locations          SELECT * FROM Locations          WHERE game_id IN (SELECT id FROM Rebuild_gone_games);
INSERT INTO Rebuild_gone_exits              SELECT * FROM Exits              WHERE game_id IN (SELECT id FROM Rebuild_gone_games);
INSERT INTO Rebuild_gone_item_templates     SELECT * FROM Item_templates     WHERE game_id IN (SELECT id FROM Rebuild_gone_games);
INSERT INTO Rebuild_gone_items              SELECT * FROM Items
 WHERE game_id IN (SELECT id FROM Rebuild_gone_games) OR template_id IN (SELECT id FROM Rebuild_gone_item_templates);
-- What stays, to test the links against.
CREATE TEMPORARY TABLE kept_locations SELECT id FROM Locations WHERE id NOT IN (SELECT id FROM Rebuild_gone_locations);
CREATE TEMPORARY TABLE kept_exits     SELECT id FROM Exits     WHERE id NOT IN (SELECT id FROM Rebuild_gone_exits);
CREATE TEMPORARY TABLE kept_items     SELECT id FROM Items     WHERE id NOT IN (SELECT id FROM Rebuild_gone_items);
ALTER TABLE kept_locations ADD PRIMARY KEY (id);
ALTER TABLE kept_exits     ADD PRIMARY KEY (id);
ALTER TABLE kept_items     ADD PRIMARY KEY (id);
INSERT INTO Rebuild_gone_loc_exits SELECT * FROM Loc_exits x
 WHERE x.loc_from_id NOT IN (SELECT id FROM kept_locations)
    OR x.loc_to_id   NOT IN (SELECT id FROM kept_locations)
    OR x.exit_id     NOT IN (SELECT id FROM kept_exits);
INSERT INTO Rebuild_gone_move_orders SELECT * FROM Move_orders
 WHERE game_id IN (SELECT id FROM Rebuild_gone_games) OR exit_id NOT IN (SELECT id FROM kept_exits);
INSERT INTO Rebuild_gone_item_orders SELECT * FROM Item_orders
 WHERE game_id IN (SELECT id FROM Rebuild_gone_games) OR item_id NOT IN (SELECT id FROM kept_items);
INSERT INTO Rebuild_gone_player_locs SELECT user_id, game_id, loc_id FROM Players
 WHERE loc_id IS NOT NULL AND loc_id NOT IN (SELECT id FROM kept_locations)
   AND game_id NOT IN (SELECT id FROM Rebuild_gone_games);

-- 3. Clear and delete. Players.update_time changes on every update, so it
-- keeps its value explicitly.
UPDATE Players p JOIN Rebuild_gone_player_locs g ON g.user_id = p.user_id AND g.game_id = p.game_id
   SET p.loc_id = NULL, p.update_time = p.update_time;
DELETE x FROM Item_orders x        JOIN Rebuild_gone_item_orders g        ON g.id = x.id;
DELETE x FROM Move_orders x        JOIN Rebuild_gone_move_orders g        ON g.id = x.id;
DELETE x FROM Loc_exits x          JOIN Rebuild_gone_loc_exits g          ON g.loc_from_id = x.loc_from_id AND g.exit_id = x.exit_id;
DELETE x FROM Items x              JOIN Rebuild_gone_items g              ON g.id = x.id;
DELETE x FROM Item_templates x     JOIN Rebuild_gone_item_templates g     ON g.id = x.id;
DELETE x FROM Exits x              JOIN Rebuild_gone_exits g              ON g.id = x.id;
DELETE x FROM Locations x          JOIN Rebuild_gone_locations g          ON g.id = x.id;
DELETE x FROM Players x            JOIN Rebuild_gone_players g            ON g.user_id = x.user_id AND g.game_id = x.game_id;
DELETE x FROM Moderators x         JOIN Rebuild_gone_moderators g         ON g.user_id = x.user_id AND g.game_id = x.game_id;
DELETE x FROM Game_orders x        JOIN Rebuild_gone_game_orders g        ON g.id = x.id;
DELETE x FROM Physics_processing x JOIN Rebuild_gone_physics_processing g ON g.id = x.id;
DELETE x FROM Auto_dusk x          JOIN Rebuild_gone_auto_dusk g          ON g.game_id = x.game_id;

-- 4. Check.
SELECT 'games' AS `what`, COUNT(*) AS `rows` FROM Rebuild_gone_games
UNION ALL SELECT 'Auto_dusk',          COUNT(*) FROM Rebuild_gone_auto_dusk
UNION ALL SELECT 'Physics_processing', COUNT(*) FROM Rebuild_gone_physics_processing
UNION ALL SELECT 'Game_orders',        COUNT(*) FROM Rebuild_gone_game_orders
UNION ALL SELECT 'Moderators',         COUNT(*) FROM Rebuild_gone_moderators
UNION ALL SELECT 'Players',            COUNT(*) FROM Rebuild_gone_players
UNION ALL SELECT 'Locations',          COUNT(*) FROM Rebuild_gone_locations
UNION ALL SELECT 'Exits',              COUNT(*) FROM Rebuild_gone_exits
UNION ALL SELECT 'Item_templates',     COUNT(*) FROM Rebuild_gone_item_templates
UNION ALL SELECT 'Items',              COUNT(*) FROM Rebuild_gone_items
UNION ALL SELECT 'Loc_exits',          COUNT(*) FROM Rebuild_gone_loc_exits
UNION ALL SELECT 'Move_orders',        COUNT(*) FROM Rebuild_gone_move_orders
UNION ALL SELECT 'Item_orders',        COUNT(*) FROM Rebuild_gone_item_orders
UNION ALL SELECT 'Players.loc_id cleared', COUNT(*) FROM Rebuild_gone_player_locs;
SELECT
    (SELECT COUNT(*) FROM Auto_dusk x          WHERE NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = x.game_id))
  + (SELECT COUNT(*) FROM Physics_processing x WHERE NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = x.game_id))
  + (SELECT COUNT(*) FROM Game_orders x        WHERE NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = x.game_id))
  + (SELECT COUNT(*) FROM Moderators x         WHERE NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = x.game_id))
  + (SELECT COUNT(*) FROM Players x            WHERE NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = x.game_id))
  + (SELECT COUNT(*) FROM Locations x          WHERE NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = x.game_id))
  + (SELECT COUNT(*) FROM Exits x              WHERE NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = x.game_id))
  + (SELECT COUNT(*) FROM Item_templates x     WHERE NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = x.game_id))
  + (SELECT COUNT(*) FROM Items x              WHERE NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = x.game_id))
  + (SELECT COUNT(*) FROM Move_orders x        WHERE NOT EXISTS (SELECT 1 FROM Games g WHERE g.id = x.game_id) OR NOT EXISTS (SELECT 1 FROM Exits e WHERE e.id = x.exit_id))
  + (SELECT COUNT(*) FROM Item_orders x        WHERE NOT EXISTS (SELECT 1 FROM Items i WHERE i.id = x.item_id))
  + (SELECT COUNT(*) FROM Loc_exits x          WHERE NOT EXISTS (SELECT 1 FROM Locations l WHERE l.id = x.loc_from_id)
                                                  OR NOT EXISTS (SELECT 1 FROM Locations l WHERE l.id = x.loc_to_id)
                                                  OR NOT EXISTS (SELECT 1 FROM Exits e WHERE e.id = x.exit_id))
  + (SELECT COUNT(*) FROM Players x            WHERE x.loc_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Locations l WHERE l.id = x.loc_id))
  + (SELECT COUNT(*) FROM Items x              WHERE x.template_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM Item_templates t WHERE t.id = x.template_id))
    AS `orphans left in this batch (want 0)`;
