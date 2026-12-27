-- physics_html: plain text made safe inside HTML (& < > " escaped), for
-- names in Cassandra's physics notices.
--
-- Access: none
-- Called by: physics_item_give, physics_item_orders, physics_item_resync,
--   physics_location_sync, physics_move_order and physics_seat_place
-- Parameters: p_text
-- Returns: the escaped text ('' for NULL)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `physics_html`(p_text text)
  RETURNS text
  DETERMINISTIC
  NO SQL
  SQL SECURITY DEFINER
  COMMENT 'Plain text made safe inside HTML (& < > " escaped), for names in Cassandra''s physics notices.'
BEGIN
  RETURN REPLACE(REPLACE(REPLACE(REPLACE(COALESCE(p_text, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;');
END
