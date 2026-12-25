-- active_people: who is playing or moderating a running game now.
--
-- Access: guest, player, staff, admin
-- Called by: GET /api/active (server/src/api/routes/games.ts)
--   (inventory: werewolf/show_active.php; views Players_active and
--   Moderators_active)
-- Parameters: none
-- Returns: one row per person and kind, by kind ('player' first), then name:
--   kind ('player' or 'moderator'), id, name
-- Errors: none
--
-- Games In Progress, as the old views. Changed on purpose (Todd,
-- 2026-12-24): a player is someone holding a seat now; a player who was
-- replaced out isn't playing any more (the old view still listed them).
-- Dead players still count, as before.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `active_people`()
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Who is playing or moderating a running game now.'
BEGIN
  SELECT a.kind, u.id, u.name
    FROM (
      SELECT DISTINCT 'player' AS kind, p.user_id
        FROM Players p
        JOIN Games g ON g.id = p.game_id AND g.status = 'In Progress'
       WHERE NOT EXISTS (SELECT 1 FROM Players later
                          WHERE later.seat_id = p.seat_id AND later.holder_number > p.holder_number)
      UNION
      SELECT DISTINCT 'moderator', m.user_id
        FROM Moderators m
        JOIN Games g ON g.id = m.game_id AND g.status = 'In Progress'
    ) a
    JOIN Users u ON u.id = a.user_id
   ORDER BY a.kind = 'moderator', u.name, u.id;
END
