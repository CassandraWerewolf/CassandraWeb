-- order_targets_fill: the players a seat's actions can target, into the
-- temporary table order_targets_list (replaced on each call).
--
-- Access: none
-- Called by: order_targets, order_submit (inventory: werewolf/php/game_orders.php,
--   game_order_targets)
-- Parameters: p_game_id; p_target_type: none, alive, dead or all; p_phase:
--   the game's phase
-- Returns: nothing; order_targets_list holds one row per target:
--   target_id (a person; NULL for the day kill victim), daykill, name,
--   status ('Living', 'Dead' or 'Day kill'), sort (the list's order)
-- Errors: none
--
-- As the old list: none for 'none'; "Today's day kill victim" first for a
-- 'dead' action by day; then the holders now of the game's seats, by name,
-- the living or the dead only as the setup says. Someone holding two seats
-- (a dead player let back in) is listed once, living if either seat is.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `order_targets_fill`(
    IN p_game_id int unsigned, IN p_target_type varchar(5), IN p_phase varchar(5))
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'The players a seat''s actions can target, into the temporary table order_targets_list (replaced on each call).'
BEGIN
  DROP TEMPORARY TABLE IF EXISTS order_targets_list;
  CREATE TEMPORARY TABLE order_targets_list (
    target_id int unsigned NULL,
    daykill boolean NOT NULL,
    name varchar(100) NOT NULL,
    status varchar(8) NOT NULL,
    sort int unsigned NOT NULL
  ) ENGINE=MEMORY;
  IF p_target_type = 'dead' AND p_phase = 'day' THEN
    INSERT INTO order_targets_list VALUES (NULL, TRUE, 'Today''s day kill victim', 'Day kill', 0);
  END IF;
  IF p_target_type IN ('alive', 'dead', 'all') THEN
    INSERT INTO order_targets_list (target_id, daykill, name, status, sort)
    SELECT x.user_id, FALSE, x.name, IF(x.living, 'Living', 'Dead'),
           ROW_NUMBER() OVER (ORDER BY x.name, x.user_id)
      FROM (SELECT u.id AS user_id, u.name, MAX(NOT COALESCE(s.death_phase IN ('Day','Night'), 0)) AS living
              FROM Seats s
              JOIN Players p ON p.seat_id = s.id
                AND NOT EXISTS (SELECT 1 FROM Players later WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)
              JOIN Users u ON u.id = p.user_id
             WHERE s.game_id = p_game_id
             GROUP BY u.id, u.name) x
     WHERE p_target_type = 'all' OR (p_target_type = 'alive') = x.living;
  END IF;
END
