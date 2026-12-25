-- am_roles_json: a template's roles, as the editor and the engine read them.
--
-- Access: none
-- Called by: am_template_get, am_game_snapshot
-- Parameters: p_template_id (AM_template.id)
-- Returns: a JSON array, by id: id, usedByGames (a seat played or was
--   promoted to it), and am_role_write's fields (the lists as role ids)
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `am_roles_json`(p_template_id int unsigned)
  RETURNS longtext
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'A template''s roles as a JSON array, as the editor and the engine read them'
BEGIN
  DECLARE v_roles longtext;
  -- Into a variable: MariaDB refuses JSON_ARRAYAGG in a function's RETURN
  -- expression ("Invalid use of group function").
  SELECT JSON_ARRAYAGG(JSON_OBJECT(
                    'id', r.id,
                    'usedByGames', EXISTS (SELECT 1 FROM Seats s WHERE s.automod_role_id = r.id OR s.automod_promoted_id = r.id) = 1,
                    'roleId', r.role_id, 'side', r.side, 'gameAction', r.game_action, 'actionDesc', r.action_desc,
                    'groupName', r.group_name, 'n0ViewKind', r.n0_view_kind, 'viewHitsAll', r.view_hits_all = 1,
                    'viewShow', r.view_show, 'viewShowRoleId', r.view_show_role_id, 'viewShowText', r.view_show_text,
                    'revealKind', r.reveal_kind, 'revealText', r.reveal_text, 'attribute', r.`attribute`,
                    'aHidden', r.a_hidden = 1, 'parity', r.parity = 1, 'promotionParity', r.promotion_parity,
                    'requireRole', r.require_role,
                    'n0Knows', JSON_EXTRACT(COALESCE((SELECT JSON_ARRAYAGG(l.role_id ORDER BY l.role_id) FROM AM_role_lists l
                                                        WHERE l.am_role_id = r.id AND l.list = 'n0_knows'), '[]'), '$'),
                    'n0ViewExclude', JSON_EXTRACT(COALESCE((SELECT JSON_ARRAYAGG(l.role_id ORDER BY l.role_id) FROM AM_role_lists l
                                                             WHERE l.am_role_id = r.id AND l.list = 'n0_view_exclude'), '[]'), '$'),
                    'viewHits', JSON_EXTRACT(COALESCE((SELECT JSON_ARRAYAGG(l.role_id ORDER BY l.role_id) FROM AM_role_lists l
                                                        WHERE l.am_role_id = r.id AND l.list = 'view_hits'), '[]'), '$'),
                    'promotion', JSON_EXTRACT(COALESCE((SELECT JSON_ARRAYAGG(l.role_id ORDER BY l.role_id) FROM AM_role_lists l
                                                         WHERE l.am_role_id = r.id AND l.list = 'promotion'), '[]'), '$')
                  ) ORDER BY r.id)
    INTO v_roles
    FROM AM_roles r WHERE r.template_id = p_template_id;
  RETURN COALESCE(v_roles, '[]');
END
