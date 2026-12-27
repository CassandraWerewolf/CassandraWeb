-- am_role_write: add a template role, or replace one, from JSON (the
-- database's form: shared/src/automod/template.ts AmRoleRow). Every field
-- is needed; each is checked, and so is how they fit together.
--
-- Access: none
-- Called by: am_role_save, am_template_import, inside their transactions
--   (the template's row already locked)
-- Parameters: p_template_id (AM_template.id); p_role_id (NULL: add one; else a
--   role of this template); p_data: a JSON object with roleId (a catalog
--   role), side (Good, Evil, Other), gameAction (none, alive, dead, all),
--   actionDesc (Kill, View, Guard, Protect, Block or null), groupName (1-50
--   characters or null; not "Dead Chat"), n0ViewKind (none, user_choice,
--   random), viewHitsAll (boolean), viewShow (role, side, named, text or null:
--   no view), viewShowRoleId (a catalog role, for named; else null),
--   viewShowText (1-100 characters, for text; else null), revealKind (none,
--   role, side, both, text), revealText (1-50 characters, for text; else null),
--   attribute (Brutal, Tough, Tinker, White Hat or null), aHidden, parity
--   (booleans), promotionParity (yes, no), requireRole (1-10), and the lists
--   n0Knows, n0ViewExclude (random N0 views only), viewHits (a view that doesn't
--   hit all: at least one), promotion: arrays of catalog role ids; OUT p_id:
--   the role's id
-- Returns: nothing
-- Errors: am_role_not_found; bad_automod_value
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` PROCEDURE `am_role_write`(
    IN p_template_id int unsigned, IN p_role_id int unsigned, IN p_data longtext, OUT p_id int unsigned)
  MODIFIES SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Add a template role, or replace one, from JSON (the database''s form: shared/src/automod/template.ts AmRoleRow). Every field is needed; each is checked, and so is how they fit together.'
BEGIN
  DECLARE v_role_id, v_show_role, v_set bigint;
  DECLARE v_side, v_action, v_desc, v_n0, v_show, v_reveal, v_attribute, v_promo varchar(20);
  DECLARE v_group varchar(1000);
  DECLARE v_show_text, v_reveal_text varchar(1000);
  DECLARE v_hits_all, v_hidden, v_parity tinyint;

  IF p_data IS NULL OR JSON_VALID(p_data) = 0 OR JSON_TYPE(p_data) <> 'OBJECT' THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
  END IF;
  IF p_role_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM AM_roles WHERE id = p_role_id AND template_id = p_template_id) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'am_role_not_found';
  END IF;

  SET v_role_id = IF(JSON_TYPE(JSON_EXTRACT(p_data, '$.roleId')) = 'INTEGER', JSON_EXTRACT(p_data, '$.roleId'), NULL);
  SET v_side = am_json_text(p_data, '$.side', 20, 0);
  SET v_action = am_json_text(p_data, '$.gameAction', 20, 0);
  SET v_desc = am_json_text(p_data, '$.actionDesc', 20, 1);
  SET v_group = am_json_text(p_data, '$.groupName', 50, 1);
  SET v_n0 = am_json_text(p_data, '$.n0ViewKind', 20, 0);
  SET v_hits_all = am_json_bool(p_data, '$.viewHitsAll');
  SET v_show = am_json_text(p_data, '$.viewShow', 20, 1);
  SET v_show_role = IF(JSON_TYPE(JSON_EXTRACT(p_data, '$.viewShowRoleId')) = 'INTEGER', JSON_EXTRACT(p_data, '$.viewShowRoleId'), NULL);
  SET v_show_text = am_json_text(p_data, '$.viewShowText', 100, 1);
  SET v_reveal = am_json_text(p_data, '$.revealKind', 20, 0);
  SET v_reveal_text = am_json_text(p_data, '$.revealText', 50, 1);
  SET v_attribute = am_json_text(p_data, '$.attribute', 20, 1);
  SET v_hidden = am_json_bool(p_data, '$.aHidden');
  SET v_parity = am_json_bool(p_data, '$.parity');
  SET v_promo = am_json_text(p_data, '$.promotionParity', 20, 0);
  SET v_set = IF(JSON_TYPE(JSON_EXTRACT(p_data, '$.requireRole')) = 'INTEGER', JSON_EXTRACT(p_data, '$.requireRole'), NULL);

  IF NOT am_catalog_role(v_role_id)
     OR v_side NOT IN ('Good', 'Evil', 'Other')
     OR v_action NOT IN ('none', 'alive', 'dead', 'all')
     OR (v_desc IS NOT NULL AND v_desc NOT IN ('Kill', 'View', 'Guard', 'Protect', 'Block'))
     OR (v_group IS NOT NULL AND (TRIM(v_group) <> v_group OR LOWER(v_group) = 'dead chat'))
     OR v_n0 NOT IN ('none', 'user_choice', 'random')
     OR v_hits_all IS NULL
     OR (v_show IS NOT NULL AND v_show NOT IN ('role', 'side', 'named', 'text'))
     OR COALESCE(v_show = 'named', 0) <> (v_show_role IS NOT NULL)
     OR (v_show_role IS NOT NULL AND NOT am_catalog_role(v_show_role))
     OR COALESCE(v_show = 'text', 0) <> (v_show_text IS NOT NULL)
     OR (v_show IS NULL AND v_hits_all = 1)
     OR v_reveal NOT IN ('none', 'role', 'side', 'both', 'text')
     OR (v_reveal = 'text') <> (v_reveal_text IS NOT NULL)
     OR (v_attribute IS NOT NULL AND v_attribute NOT IN ('Brutal', 'Tough', 'Tinker', 'White Hat'))
     OR v_hidden IS NULL OR v_parity IS NULL
     OR v_promo NOT IN ('yes', 'no')
     OR v_set IS NULL OR v_set NOT BETWEEN 1 AND 10
     OR COALESCE(JSON_TYPE(JSON_EXTRACT(p_data, '$.n0ViewExclude')), '') <> 'ARRAY'
     OR COALESCE(JSON_TYPE(JSON_EXTRACT(p_data, '$.viewHits')), '') <> 'ARRAY'
     OR (v_n0 <> 'random' AND JSON_LENGTH(p_data, '$.n0ViewExclude') > 0)
     OR ((v_show IS NULL OR v_hits_all = 1) AND JSON_LENGTH(p_data, '$.viewHits') > 0)
     OR (v_show IS NOT NULL AND v_hits_all = 0 AND JSON_LENGTH(p_data, '$.viewHits') = 0) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bad_automod_value';
  END IF;

  IF p_role_id IS NULL THEN
    INSERT INTO AM_roles (template_id, role_id, side, game_action, action_desc, group_name, n0_view_kind, view_hits_all, view_show,
                          view_show_role_id, view_show_text, reveal_kind, reveal_text, `attribute`, a_hidden, parity, promotion_parity, require_role)
    VALUES (p_template_id, v_role_id, v_side, v_action, v_desc, v_group, v_n0, v_hits_all, v_show,
            v_show_role, v_show_text, v_reveal, v_reveal_text, v_attribute, v_hidden, v_parity, v_promo, v_set);
    SET p_id = LAST_INSERT_ID();
  ELSE
    UPDATE AM_roles
       SET role_id = v_role_id, side = v_side, game_action = v_action, action_desc = v_desc, group_name = v_group,
           n0_view_kind = v_n0, view_hits_all = v_hits_all, view_show = v_show, view_show_role_id = v_show_role,
           view_show_text = v_show_text, reveal_kind = v_reveal, reveal_text = v_reveal_text, `attribute` = v_attribute,
           a_hidden = v_hidden, parity = v_parity, promotion_parity = v_promo, require_role = v_set
     WHERE id = p_role_id;
    SET p_id = p_role_id;
  END IF;

  CALL am_role_list_write(p_id, 'n0_knows', JSON_EXTRACT(p_data, '$.n0Knows'));
  CALL am_role_list_write(p_id, 'n0_view_exclude', JSON_EXTRACT(p_data, '$.n0ViewExclude'));
  CALL am_role_list_write(p_id, 'view_hits', JSON_EXTRACT(p_data, '$.viewHits'));
  CALL am_role_list_write(p_id, 'promotion', JSON_EXTRACT(p_data, '$.promotion'));
END
