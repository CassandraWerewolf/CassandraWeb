-- Rebuild migration 28: Fun Statistics worked out ahead of time (step 5.4b).
--
-- The old page ran a stored SQL query (the Stats table) each time someone
-- picked a stat: 0.4-0.9 s each. The rebuild works every stat out once an
-- hour (procedure stats_refresh, run by the jobs service; until phase 6 by
-- npm run stats:refresh) and keeps the answer here, so the page only reads:
--
-- 1. Stat_results: one row per stat: its title, its columns (JSON), how many
--    rows it has, when it was worked out and how long that took.
-- 2. Stat_rows: each stat's rows in order (pos 1 is the first), one JSON
--    object per row with ids and names (players: id, name; games: id,
--    number, title, threadId), so "Top 10" reads 10 rows by primary key.
--
-- The Stats table (the old SQL text) is no longer read; it is dropped at
-- cutover with the old site.
--
-- Run as root on the werewolf database after migration 27. Rollback:
-- 2026-12-rebuild-28-stat-results-rollback.sql (drops both tables; nothing
-- else depends on them).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

CREATE TABLE `Stat_results` (
  `stat_id` smallint(5) unsigned NOT NULL COMMENT 'The stat''s number (the old Stats.id; procedure stat_<id>)',
  `title` varchar(100) NOT NULL,
  `columns_json` longtext NOT NULL COMMENT 'The columns in order: key, label, kind (player, game, int, decimal, percent, date, text)' CHECK (json_valid(`columns_json`)),
  `row_count` int(10) unsigned NOT NULL DEFAULT 0,
  `refreshed_at` datetime(3) NOT NULL COMMENT 'When stats_refresh last worked it out',
  `took_ms` int(10) unsigned NOT NULL DEFAULT 0 COMMENT 'How long that took',
  PRIMARY KEY (`stat_id`)
) COMMENT='Fun Statistics, worked out ahead of time by stats_refresh (rebuild migration 28); rows in Stat_rows';

CREATE TABLE `Stat_rows` (
  `stat_id` smallint(5) unsigned NOT NULL,
  `pos` int(10) unsigned NOT NULL COMMENT '1 for the first row',
  `data` longtext NOT NULL COMMENT 'One row: a JSON object keyed by the stat''s column keys' CHECK (json_valid(`data`)),
  PRIMARY KEY (`stat_id`, `pos`),
  CONSTRAINT `fk_Stat_rows_stat_id` FOREIGN KEY (`stat_id`) REFERENCES `Stat_results` (`stat_id`) ON DELETE RESTRICT ON UPDATE RESTRICT
) COMMENT='Each Fun Statistic''s rows in order (rebuild migration 28)';

-- After: both tables exist and are empty until the first stats_refresh.
SELECT (SELECT COUNT(*) FROM Stat_results) AS `stats`, (SELECT COUNT(*) FROM Stat_rows) AS `rows`;
