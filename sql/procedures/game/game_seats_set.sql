-- game_seats_set: a moderator changes seats: role, role type, team, result,
-- alias and its color, death, the moderator's comment; one seat or many at
-- once, only the fields sent.
--
-- Access: player, staff, admin
-- Called by: PUT /api/games/:id/seats/:seat (a list of one) and
--   PUT /api/games/:id/seats (inventory: werewolf/edit_game.php s_player,
--   s_alias, s_rolename, s_roletype, s_team, s_deaths)
-- Parameters: p_user_id (the logged-in user), p_game_id; p_seats: a JSON
--   array of objects: seat (its id), and any of roleName, roleType (a Roles
--   id), team (Good, Evil, Other or null), result (Won, Lost or null: follow
--   the team), alias, aliasColor (#rrggbb), deathPhase (Day, Night or null:
--   alive), deathDay, modComment. A field left out stays as it is; null
--   clears it. Node trims the text and cleans the comment.
-- Returns: nothing
-- Errors: game_not_found; game_canceled; not_editor; bad_seat_value (an empty
--   list, a seat twice, or a value that doesn't fit); seat_not_found (a seat
--   of another game); alias_in_use (an alias another seat of the game has)
--
-- The old forms matched their rows to seats by position in a name-sorted
-- list, so a seat added in between shifted every value; each item names its
-- seat. Saving no longer clears a replacement request (the old single-seat
-- form did, because it also put the replacement in): seat_replacement_set
-- and seat_handover do that, and a death given here ends it (a dead seat
-- needs no replacement; the old site left it standing). Aliases repeated in old games stay; only a seat
-- being given an alias is checked.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `game_seats_set`(
    IN p_user_id int unsigned, IN p_game_id int unsigned, IN p_seats longtext)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A moderator changes seats: role, role type, team, result, alias and its color, death, the moderator''s comment; one seat or many at once, only the fields sent.'
BEGIN
  DECLARE v_status varchar(20);
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    DROP TEMPORARY TABLE IF EXISTS seat_changes;
    RESIGNAL;
  END;

  START TRANSACTION;
  CALL game_lock_for_edit(p_user_id, p_game_id, 0, v_status);
  IF JSON_VALID(p_seats) = 0 OR JSON_TYPE(p_seats) <> 'ARRAY' OR JSON_LENGTH(p_seats) = 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_seat_value';
  END IF;
  DROP TEMPORARY TABLE IF EXISTS seat_changes;
  CREATE TEMPORARY TABLE seat_changes AS
    SELECT j.*
      FROM JSON_TABLE(p_seats, '$[*]' COLUMNS (
             seat_id bigint PATH '$.seat',
             has_role_name tinyint EXISTS PATH '$.roleName', role_name longtext PATH '$.roleName',
             has_role_type tinyint EXISTS PATH '$.roleType', role_type bigint PATH '$.roleType',
             has_team tinyint EXISTS PATH '$.team', team longtext PATH '$.team',
             has_result tinyint EXISTS PATH '$.result', result longtext PATH '$.result',
             has_alias tinyint EXISTS PATH '$.alias', alias longtext PATH '$.alias',
             has_alias_color tinyint EXISTS PATH '$.aliasColor', alias_color longtext PATH '$.aliasColor',
             has_death_phase tinyint EXISTS PATH '$.deathPhase', death_phase longtext PATH '$.deathPhase',
             has_death_day tinyint EXISTS PATH '$.deathDay', death_day bigint PATH '$.deathDay',
             has_mod_comment tinyint EXISTS PATH '$.modComment', mod_comment longtext PATH '$.modComment')) j;

  IF EXISTS (SELECT 1 FROM seat_changes
              WHERE seat_id IS NULL
                 OR (has_role_name AND CHAR_LENGTH(role_name) > 100)
                 OR (has_role_type AND (role_type IS NULL OR NOT EXISTS (SELECT 1 FROM Roles r WHERE r.id = role_type)))
                 OR (has_team AND team IS NOT NULL AND team NOT IN ('Good', 'Evil', 'Other'))
                 OR (has_result AND result IS NOT NULL AND result NOT IN ('Won', 'Lost'))
                 OR (has_alias AND CHAR_LENGTH(alias) > 50)
                 OR (has_alias_color AND (alias_color IS NULL OR alias_color NOT REGEXP '^#[0-9A-Fa-f]{6}$'))
                 OR (has_death_phase AND death_phase IS NOT NULL AND death_phase NOT IN ('Day', 'Night'))
                 OR (has_death_day AND death_day IS NOT NULL AND (death_day < 0 OR death_day > 999))
                 OR (has_mod_comment AND CHAR_LENGTH(mod_comment) > 10000))
     OR (SELECT COUNT(*) FROM seat_changes) <> (SELECT COUNT(DISTINCT seat_id) FROM seat_changes) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_seat_value';
  END IF;
  IF EXISTS (SELECT 1 FROM seat_changes c LEFT JOIN Seats s ON s.id = c.seat_id AND s.game_id = p_game_id WHERE s.id IS NULL) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'seat_not_found';
  END IF;

  UPDATE Seats s JOIN seat_changes c ON c.seat_id = s.id
     SET s.role_name = IF(c.has_role_name, c.role_name, s.role_name),
         s.role_id = IF(c.has_role_type, c.role_type, s.role_id),
         s.side = IF(c.has_team, c.team, s.side),
         s.result_override = IF(c.has_result, c.result, s.result_override),
         s.player_alias = IF(c.has_alias, c.alias, s.player_alias),
         s.alias_color = IF(c.has_alias_color, c.alias_color, s.alias_color),
         s.death_phase = IF(c.has_death_phase, c.death_phase, s.death_phase),
         s.death_day = IF(c.has_death_day, c.death_day, s.death_day),
         s.mod_comment = IF(c.has_mod_comment, c.mod_comment, s.mod_comment),
         s.need_replace = IF(c.has_death_phase AND c.death_phase IS NOT NULL, NULL, s.need_replace);

  IF EXISTS (SELECT 1 FROM seat_changes c
               JOIN Seats a ON a.id = c.seat_id
               JOIN Seats b ON b.game_id = a.game_id AND b.id <> a.id AND b.player_alias = a.player_alias
              WHERE c.has_alias AND a.player_alias IS NOT NULL AND a.player_alias <> '') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'alias_in_use';
  END IF;
  DROP TEMPORARY TABLE seat_changes;
  CALL live_event_add('game', p_game_id, NULL, NULL, NULL, NULL, NULL, NULL);
  COMMIT;
END
