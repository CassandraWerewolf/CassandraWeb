-- profile_get: a player's profile page.
--
-- Access: player, staff, admin
-- Called by: GET /api/players/:id/profile (server/src/api/routes/players.ts)
--   (inventory: werewolf/players/show_player_profile.php)
-- Parameters: p_viewer_id: the logged-in user; p_player_id
-- Returns: one row, or none for an unknown player:
--   id, name, has_profile (0 when they never made one: the other columns
--   are then NULL, max_messages and chat_color included)
--   avatar, rl_name, email_addr, twitter_name, name_origin, gender, location,
--   mbti, free_hours, job, family, religion, max_messages, comments,
--   chat_color: as stored
--   age: whole years from the birthday (the birthday itself only to its owner)
--   b_date: the birthday, only when the viewer is the player
--   time_zone, gmt, zone_description: their time zone
--   wotw JSON [{num, start_date, thread_id}] by week, or NULL
-- Errors: none
--
-- Every logged-in player sees the same fields, as today: players typed them
-- for this page.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `profile_get`(
  IN p_viewer_id int unsigned,
  IN p_player_id int unsigned
)
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A player''s profile page.'
BEGIN
  SELECT u.id, u.name, (b.user_id IS NOT NULL) AS has_profile,
         b.avatar, b.rl_name, b.email_addr, b.twitter_name, b.name_origin, b.gender, b.location,
         b.mbti, b.free_hours, b.job, b.family, b.religion, b.max_messages, b.comments, b.chat_color,
         TIMESTAMPDIFF(YEAR, b.b_date, CURDATE()) AS age,
         IF(p_viewer_id = u.id, b.b_date, NULL) AS b_date,
         t.zone AS time_zone, t.GMT AS gmt, t.description AS zone_description,
         (SELECT JSON_ARRAYAGG(JSON_OBJECT('num', w.num, 'start_date', w.start_date, 'thread_id', w.thread_id)
                               ORDER BY w.num, w.id)
            FROM Wotw w WHERE w.user_id = u.id) AS wotw
    FROM Users u
    LEFT JOIN Bio b ON b.user_id = u.id
    LEFT JOIN Timezones t ON t.zone = b.time_zone AND b.time_zone <> ''
   WHERE u.id = p_player_id;
END
