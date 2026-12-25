-- order_actions: a seat's game order actions as a list: the moderator's
-- comma-separated setup, each part trimmed, blank parts left out.
--
-- Access: none
-- Called by: order_seat, order_status, order_setup_set
-- Parameters: p_desc (Seats.ga_desc)
-- Returns: a JSON array of strings, in the setup's order ([] for none)
-- Errors: none
--
-- The old form offered each part untrimmed (a leading space was part of the
-- value sent back); the new rules trim them.
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `order_actions`(p_desc mediumtext)
  RETURNS longtext
  DETERMINISTIC
  NO SQL
  SQL SECURITY DEFINER
  COMMENT 'A seat''s game order actions as a list: the moderator''s comma-separated setup, each part trimmed, blank parts left out.'
BEGIN
  DECLARE v_rest mediumtext DEFAULT COALESCE(p_desc, '');
  DECLARE v_out longtext DEFAULT JSON_ARRAY();
  DECLARE v_part mediumtext;
  DECLARE v_pos int;
  WHILE CHAR_LENGTH(v_rest) > 0 DO
    SET v_pos = LOCATE(',', v_rest);
    IF v_pos = 0 THEN
      SET v_part = v_rest, v_rest = '';
    ELSE
      SET v_part = LEFT(v_rest, v_pos - 1), v_rest = SUBSTRING(v_rest, v_pos + 1);
    END IF;
    SET v_part = REGEXP_REPLACE(v_part, '^\\s+|\\s+$', '');
    IF CHAR_LENGTH(v_part) > 0 THEN
      SET v_out = JSON_ARRAY_APPEND(v_out, '$', v_part);
    END IF;
  END WHILE;
  RETURN v_out;
END
