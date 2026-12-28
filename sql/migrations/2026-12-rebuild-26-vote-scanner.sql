-- Rebuild migration 26: what the TypeScript vote scanner needs from the
-- database (phase 6, step 2; Todd's decision 5, 2026-12-24).
--
-- 1. Vote_nicknames: the nicknames a vote may use for a player ("[vote
--    abbrev]"), until now the file bin/short.txt that the Perl scanner read.
--    One row per line of that file, in its order (id), tied to the player's
--    account rather than the name, so a rename keeps the nickname. A
--    nickname is unique (ignoring case); the scanner compares lower-cased.
--    Every name in the file must match an account, or the migration stops
--    before changing anything.
-- 2. Games.votes_scanned_to: the last post (Posts.article_id) the scanner has
--    read. The Perl worked it out on each run as "the newest post before
--    this collection"; the new scanner keeps it, so a scan that is saved
--    moves it in the same transaction (procedure votes_scan_apply) and two
--    runs can't read the same posts twice. Filled with each game's newest
--    post: the Perl had read every stored post. No foreign key: deleting a
--    game deletes its posts first (trigger Games_bd).
--
-- Run as root on the werewolf database after migration 25. Rollback:
-- 2026-12-rebuild-26-vote-scanner-rollback.sql.

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;
SET @skip_triggers = 1;

-- 1. Before: neither may exist yet (a second run stops here), and every
--    nickname's player must exist.
CREATE TEMPORARY TABLE `mig26_short` (
  `id` int unsigned NOT NULL PRIMARY KEY,
  `nickname` varchar(50) NOT NULL,
  `name` varchar(50) NOT NULL
);
INSERT INTO `mig26_short` (id, nickname, name) VALUES
  (1, LCASE('pds'), 'PolkaDotSox'),
  (2, LCASE('bpd'), 'BagpipeDan'),
  (3, LCASE('mdp'), 'mdp4828'),
  (4, LCASE('bsn'), 'buffalospynovel'),
  (5, LCASE('ron'), 'Ron Stuckel'),
  (6, LCASE('nay'), 'noaceyet'),
  (7, LCASE('blue'), 'bluebehir'),
  (8, LCASE('omoms'), 'OldestManOnMySpace'),
  (9, LCASE('taa'), 'thearchangel'),
  (10, LCASE('jason'), 'woodjh'),
  (11, LCASE('emily'), 'enwood'),
  (12, LCASE('cindy'), 'ctrzn'),
  (13, LCASE('kevin'), 'khcst5'),
  (14, LCASE('joe'), 'Joseph Hill'),
  (15, LCASE('mouse'), 'Anonymouse512'),
  (16, LCASE('deb'), 'deborahjeanne'),
  (17, LCASE('bfl'), 'bigfluffylemon'),
  (18, LCASE('bann'), 'TheBannister'),
  (19, LCASE('pirate'), 'jmilum'),
  (20, LCASE('spam'), 'Dispaminite'),
  (21, LCASE('darrin'), 'DarrinWilliams'),
  (22, LCASE('bos'), 'bosworthdelajive'),
  (23, LCASE('$2m'), 'twomillionbucks'),
  (24, LCASE('sai'), 'SaiSaysPlayGo'),
  (25, LCASE('ao'), 'Auramine O'),
  (26, LCASE('http'), 'Accatitippi'),
  (27, LCASE('@'), 'Urza47'),
  (28, LCASE('toast'), 'saberwolf13'),
  (29, LCASE('ben'), 'ben_tyrer'),
  (30, LCASE('night'), 'Nightshade935'),
  (31, LCASE('vvv'), 'Veni Vidi Vici'),
  (32, LCASE('shark'), 'redshark92'),
  (33, LCASE('milk'), 'imilkman'),
  (34, LCASE('rc'), 'RCSparrow'),
  (35, LCASE('lemon'), 'nolemonplease'),
  (36, LCASE('owl'), 'hibou'),
  (37, LCASE('md'), 'MD1616'),
  (38, LCASE('lj'), 'ljtrigirl'),
  (39, LCASE('bt'), 'bluetorch'),
  (40, LCASE('brian'), 'itsbrianyay'),
  (41, LCASE('max'), 'maximumsaximum'),
  (42, LCASE('ali'), 'aligator7'),
  (43, LCASE('lamb'), 'littlelambchopx');

DELIMITER //
BEGIN NOT ATOMIC
  IF EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Vote_nicknames')
     OR EXISTS (SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'Games' AND COLUMN_NAME = 'votes_scanned_to') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Vote_nicknames or Games.votes_scanned_to already exists: migration 26 has run already.';
  END IF;
  IF (SELECT COUNT(*) FROM `mig26_short` s WHERE NOT EXISTS (SELECT 1 FROM Users u WHERE u.name = s.name)) > 0 THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'A nickname''s player has no account: nothing changed.';
  END IF;
END //
DELIMITER ;

-- 2. The nicknames.
CREATE TABLE `Vote_nicknames` (
  `id` int unsigned NOT NULL AUTO_INCREMENT,
  `user_id` int(3) unsigned NOT NULL,
  `nickname` varchar(50) NOT NULL COMMENT 'Lower case; a vote may name the player by it',
  PRIMARY KEY (`id`),
  UNIQUE KEY `nickname` (`nickname`),
  KEY `fk_Vote_nicknames_user_id` (`user_id`),
  CONSTRAINT `fk_Vote_nicknames_user_id` FOREIGN KEY (`user_id`) REFERENCES `Users` (`id`) ON DELETE CASCADE ON UPDATE RESTRICT,
  CONSTRAINT `chk_Vote_nicknames_nickname` CHECK (CHAR_LENGTH(`nickname`) > 0 AND `nickname` NOT REGEXP '^[[:space:]]|[[:space:]]$')
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_uca1400_ai_ci
  COMMENT='Players'' nicknames for the vote scanner (was bin/short.txt); rebuild migration 26';

INSERT INTO `Vote_nicknames` (id, user_id, nickname)
SELECT s.id, u.id, s.nickname FROM `mig26_short` s JOIN Users u ON u.name = s.name ORDER BY s.id;

-- 3. The scanner's place in each game.
ALTER TABLE Games
  ADD COLUMN `votes_scanned_to` int(11) DEFAULT NULL COMMENT 'The last post (Posts.article_id) the vote scanner has read; NULL: none yet' AFTER `updated_tally`;

UPDATE Games g
  JOIN (SELECT game_id, MAX(article_id) AS last_post FROM Posts GROUP BY game_id) p ON p.game_id = g.id
   SET g.votes_scanned_to = p.last_post;

DROP TEMPORARY TABLE `mig26_short`;
SET @skip_triggers = NULL;

-- 4. After.
SELECT (SELECT COUNT(*) FROM `Vote_nicknames`) AS `nicknames (want 43)`,
       (SELECT COUNT(DISTINCT user_id) FROM `Vote_nicknames`) AS `players with a nickname`,
       (SELECT COUNT(*) FROM Games WHERE votes_scanned_to IS NOT NULL) AS `games with a scan place`,
       (SELECT COUNT(DISTINCT game_id) FROM Posts) AS `games with posts (want the same)`,
       (SELECT COUNT(*) FROM Games g WHERE g.votes_scanned_to <> (SELECT MAX(article_id) FROM Posts p WHERE p.game_id = g.id)) AS `places not at the newest post (want 0)`;
