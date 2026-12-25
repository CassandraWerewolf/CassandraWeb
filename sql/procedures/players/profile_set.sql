-- profile_set: save your own profile (every field but the avatar, which
-- avatar_set keeps).
--
-- Access: player, staff, admin
-- Called by: PUT /api/me/profile (server/src/api/routes/players.ts)
--   (inventory: werewolf/players/add_profile.php, edit_profile.php)
-- Parameters: p_user_id: the logged-in user (always your own profile); then
--   each field, NULL for empty: p_rl_name (real name), p_email_addr,
--   p_twitter_name, p_name_origin, p_b_date (birthday), p_gender ('M' or
--   'F'), p_location, p_time_zone (a zone's letter), p_mbti, p_free_hours,
--   p_job, p_family, p_religion, p_max_messages (new chat messages shown at
--   once; 0: all), p_comments, p_chat_color ('#rrggbb'). Node has checked
--   the lengths and cleaned the long texts (safeHtml).
-- Returns: nothing
-- Errors: bad_time_zone (not one of the zones); bad_color (not #rrggbb);
--   bad_birthday (in the future, or before 1900); bad_number (max_messages
--   below 0); bad_gender (not M or F)
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `profile_set`(
  IN p_user_id int unsigned,
  IN p_rl_name varchar(50),
  IN p_email_addr varchar(50),
  IN p_twitter_name varchar(50),
  IN p_name_origin mediumtext,
  IN p_b_date date,
  IN p_gender varchar(1),
  IN p_location varchar(200),
  IN p_time_zone varchar(1),
  IN p_mbti mediumtext,
  IN p_free_hours mediumtext,
  IN p_job mediumtext,
  IN p_family mediumtext,
  IN p_religion mediumtext,
  IN p_max_messages int,
  IN p_comments mediumtext,
  IN p_chat_color varchar(7)
)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Save your own profile (every field but the avatar, which avatar_set keeps).'
BEGIN
  IF p_time_zone IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM Timezones t WHERE CAST(t.zone AS BINARY) = CAST(p_time_zone AS BINARY)) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_time_zone';
  END IF;
  IF p_chat_color IS NOT NULL AND NOT (CAST(p_chat_color AS BINARY) REGEXP '^#[0-9A-Fa-f]{6}$') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_color';
  END IF;
  IF p_b_date IS NOT NULL AND (p_b_date > CURDATE() OR p_b_date < '1900-01-01') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_birthday';
  END IF;
  IF p_max_messages IS NULL OR p_max_messages < 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_number';
  END IF;
  IF p_gender IS NOT NULL AND p_gender NOT IN ('M', 'F') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_gender';
  END IF;

  INSERT INTO Bio (user_id, rl_name, email_addr, twitter_name, name_origin, b_date, gender, location,
                   time_zone, mbti, free_hours, job, family, religion, max_messages, comments, chat_color)
  VALUES (p_user_id, p_rl_name, p_email_addr, p_twitter_name, p_name_origin, p_b_date, p_gender, p_location,
          p_time_zone, p_mbti, p_free_hours, p_job, p_family, p_religion, p_max_messages, p_comments,
          COALESCE(p_chat_color, '#000000'))
  ON DUPLICATE KEY UPDATE
    rl_name = VALUES(rl_name), email_addr = VALUES(email_addr), twitter_name = VALUES(twitter_name),
    name_origin = VALUES(name_origin), b_date = VALUES(b_date), gender = VALUES(gender),
    location = VALUES(location), time_zone = VALUES(time_zone), mbti = VALUES(mbti),
    free_hours = VALUES(free_hours), job = VALUES(job), family = VALUES(family),
    religion = VALUES(religion), max_messages = VALUES(max_messages), comments = VALUES(comments),
    chat_color = VALUES(chat_color);
END
