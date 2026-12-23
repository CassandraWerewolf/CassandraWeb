-- Rebuild migration 15: automod roles of deleted templates.
--
-- Orphan batch 4 of the foreign-key work, the last one, approved by Todd
-- 2026-12-23.
--
--   AM_roles (757)  the roles of 66 automod templates that were deleted; no
--       player and no game uses them. Deleted.
--   Players.automod_role_id (3)  points at a role that no longer exists, and
--       the game's template offers no certain replacement (game 736: the five
--       matching roles belong to other players, or none matches; game 1926: two
--       unused candidates). Cleared.
--
-- After this, every relationship of the foreign-key audit is free of orphans.
-- Rebuild_am_gone_roles keeps the deleted roles and Rebuild_am_role_fixes the
-- cleared references, for the rollback.
--
-- Rollback: 2026-12-rebuild-15-automod-roles-rollback.sql. Run as root, with
-- the site stopped, after migration 14.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;  -- no trigger fires (migration 05)
SET SESSION sql_mode = 'STRICT_TRANS_TABLES,ERROR_FOR_DIVISION_BY_ZERO,NO_AUTO_CREATE_USER,NO_ENGINE_SUBSTITUTION';

-- 1. Note what changes.
CREATE TABLE Rebuild_am_gone_roles LIKE AM_roles;
INSERT INTO Rebuild_am_gone_roles SELECT * FROM AM_roles r
 WHERE NOT EXISTS (SELECT 1 FROM AM_template t WHERE t.id = r.template_id)
   AND NOT EXISTS (SELECT 1 FROM Players p WHERE p.automod_role_id = r.id OR p.automod_promoted_id = r.id);
CREATE TABLE Rebuild_am_role_fixes (
  user_id         int unsigned NOT NULL,
  game_id         int unsigned NOT NULL,
  automod_role_id int unsigned NOT NULL COMMENT 'the missing role it pointed at',
  PRIMARY KEY (user_id, game_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Rebuild migration 15: player automod roles it cleared, for the rollback';
INSERT INTO Rebuild_am_role_fixes SELECT user_id, game_id, automod_role_id FROM Players p
 WHERE automod_role_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM AM_roles r WHERE r.id = p.automod_role_id);

-- 2. Apply. Players.update_time changes on every update, so it keeps its
-- value explicitly.
UPDATE Players p JOIN Rebuild_am_role_fixes f ON f.user_id = p.user_id AND f.game_id = p.game_id
   SET p.automod_role_id = NULL, p.update_time = p.update_time;
DELETE r FROM AM_roles r JOIN Rebuild_am_gone_roles g ON g.id = r.id;

-- 3. Check.
SELECT (SELECT COUNT(*) FROM Rebuild_am_gone_roles) AS `roles deleted`,
       (SELECT COUNT(*) FROM Rebuild_am_role_fixes) AS `player roles cleared`,
       (SELECT COUNT(*) FROM AM_roles r WHERE NOT EXISTS (SELECT 1 FROM AM_template t WHERE t.id = r.template_id))
     + (SELECT COUNT(*) FROM Players p WHERE p.automod_role_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM AM_roles r WHERE r.id = p.automod_role_id))
     + (SELECT COUNT(*) FROM Players p WHERE p.automod_promoted_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM AM_roles r WHERE r.id = p.automod_promoted_id))
       AS `automod orphans left (want 0)`;
