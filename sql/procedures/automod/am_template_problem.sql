-- am_template_problem: why a template can't leave Edit mode, or NULL when
-- nothing stops it. The same "block" checks as templateProblems in
-- shared/src/automod/template.ts, which the editor shows; the codes match.
--
-- Access: none
-- Called by: am_game_create, am_template_get and am_template_set_mode
--   (inventory: werewolf/automod/change_mode.php: the sets add up, enough roles,
--   a rule set; the rest are new in the rebuild, the engine's needs)
-- Parameters: p_template_id (AM_template.id)
-- Returns: no_players, sets_total, set_short, no_ruleset, unknown_placeholder
--   (a {{…}} other than {{dusk}}, {{dawn}}, {{tiebreaker}}), no_parity,
--   set_missing, kill_group, group_dead_chat, view_missing, action_targets,
--   n0_random, n0_choice, n0_view, brutal_hidden; or NULL
-- Errors: none
CREATE OR REPLACE DEFINER = `cassy_owner`@`localhost` FUNCTION `am_template_problem`(p_template_id int unsigned)
  RETURNS varchar(30)
  NOT DETERMINISTIC
  READS SQL DATA
  SQL SECURITY DEFINER
  COMMENT 'Why a template can''t leave Edit mode, or NULL when nothing stops it. The same "block" checks as templateProblems in shared/src/automod/template.ts, which the editor shows; the codes match.'
BEGIN
  DECLARE v_players int;
  DECLARE v_sets varchar(100);
  DECLARE v_random_n0 varchar(3);
  DECLARE v_ruleset mediumtext;
  DECLARE v_count int DEFAULT 0;
  DECLARE v_total int DEFAULT 0;
  DECLARE CONTINUE HANDLER FOR NOT FOUND SET v_players = NULL;

  SELECT t.num_players, REPLACE(t.num_player_sets, ' ', ''), t.random_n0, t.ruleset
    INTO v_players, v_sets, v_random_n0, v_ruleset
    FROM AM_template t WHERE t.id = p_template_id;
  IF v_sets IS NULL OR v_sets NOT REGEXP '^[0-9]+(,[0-9]+)*$' THEN
    SET v_sets = NULL;
  ELSE
    SET v_count = CHAR_LENGTH(v_sets) - CHAR_LENGTH(REPLACE(v_sets, ',', '')) + 1;
    SELECT SUM(j.s) INTO v_total FROM JSON_TABLE(CONCAT('[', v_sets, ']'), '$[*]' COLUMNS (s int PATH '$')) j;
  END IF;

  IF v_players IS NULL OR v_players < 1 THEN RETURN 'no_players'; END IF;
  IF v_total <> v_players THEN RETURN 'sets_total'; END IF;
  IF EXISTS (SELECT 1 FROM JSON_TABLE(CONCAT('[', COALESCE(v_sets, ''), ']'), '$[*]' COLUMNS (n FOR ORDINALITY, s int PATH '$')) j
              WHERE j.s > (SELECT COUNT(*) FROM AM_roles r WHERE r.template_id = p_template_id AND r.require_role = j.n)) THEN
    RETURN 'set_short';
  END IF;
  IF v_ruleset NOT REGEXP '[^[:space:]]' THEN RETURN 'no_ruleset'; END IF;
  IF REGEXP_REPLACE(v_ruleset, '(?i)\\{\\{\\s*(dusk|dawn|tiebreaker)\\s*\\}\\}', '') REGEXP '\\{\\{[^{}]*\\}\\}' THEN
    RETURN 'unknown_placeholder';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM AM_roles r WHERE r.template_id = p_template_id AND r.parity = 1) THEN RETURN 'no_parity'; END IF;
  IF EXISTS (SELECT 1 FROM AM_roles r WHERE r.template_id = p_template_id AND r.require_role > v_count) THEN RETURN 'set_missing'; END IF;
  IF EXISTS (SELECT 1 FROM AM_roles r WHERE r.template_id = p_template_id AND r.action_desc = 'Kill' AND r.group_name IS NULL) THEN
    RETURN 'kill_group';
  END IF;
  IF EXISTS (SELECT 1 FROM AM_roles r WHERE r.template_id = p_template_id AND LOWER(r.group_name) = 'dead chat') THEN RETURN 'group_dead_chat'; END IF;
  IF EXISTS (SELECT 1 FROM AM_roles r WHERE r.template_id = p_template_id AND r.action_desc = 'View' AND r.view_show IS NULL) THEN
    RETURN 'view_missing';
  END IF;
  IF EXISTS (SELECT 1 FROM AM_roles r WHERE r.template_id = p_template_id AND r.action_desc IS NOT NULL AND r.game_action = 'none') THEN
    RETURN 'action_targets';
  END IF;
  IF v_random_n0 = 'no' AND EXISTS (SELECT 1 FROM AM_roles r WHERE r.template_id = p_template_id AND r.n0_view_kind = 'random') THEN
    RETURN 'n0_random';
  END IF;
  IF v_random_n0 = 'yes' AND EXISTS (SELECT 1 FROM AM_roles r WHERE r.template_id = p_template_id AND r.n0_view_kind = 'user_choice') THEN
    RETURN 'n0_choice';
  END IF;
  IF EXISTS (SELECT 1 FROM AM_roles r WHERE r.template_id = p_template_id AND r.n0_view_kind <> 'none' AND r.view_show IS NULL) THEN
    RETURN 'n0_view';
  END IF;
  IF EXISTS (SELECT 1 FROM AM_roles r WHERE r.template_id = p_template_id AND r.`attribute` = 'Brutal' AND r.a_hidden = 1) THEN
    RETURN 'brutal_hidden';
  END IF;
  RETURN NULL;
END
