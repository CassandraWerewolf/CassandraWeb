-- html_escape: plain text made safe to put inside HTML: & < > " ' as
-- entities.
--
-- Access: none
-- Called by: order_submit (the action and target names in an order's chat line)
-- Parameters: p_text
-- Returns: the escaped text; NULL for NULL
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `html_escape`(p_text text)
  RETURNS text
  DETERMINISTIC
  NO SQL
  SQL SECURITY DEFINER
  COMMENT 'Plain text made safe to put inside HTML: & < > " '' as entities.'
RETURN REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(p_text, '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;'), '''', '&#39;')
