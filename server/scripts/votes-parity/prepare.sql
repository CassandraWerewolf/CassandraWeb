-- The vote scanner's parity check: readies the THROWAWAY copy of the rebuild
-- database that remote.sh makes. Never run it on a real database.
--
-- 1. No one dead yet in games with the vote counter: every thread is scanned
--    from its first post, as after init_votes, and a [killed] in the thread
--    takes the player out from then on (the Perl and the TypeScript alike).
-- 2. The Perl reads the old Replacements table, kept as Rebuild21_replacements.
-- 3. The new runner's procedures need their owner, and an account to call
--    them (the jobs account; the password only works inside this copy, which
--    has no network).

SET @skip_triggers = 1;
UPDATE Seats s JOIN Games g ON g.id = s.game_id
   SET s.death_phase = NULL, s.death_day = NULL
 WHERE g.auto_vt <> 'No';
SET @skip_triggers = NULL;

CREATE VIEW Replacements AS
  SELECT id, user_id, game_id, replace_id, replaced_at FROM Rebuild21_replacements;

CREATE USER 'cassy_owner'@'localhost';
GRANT ALL ON werewolf.* TO 'cassy_owner'@'localhost';
CREATE USER 'cassy_jobs'@'%' IDENTIFIED BY 'throwaway';
GRANT EXECUTE ON werewolf.* TO 'cassy_jobs'@'%';
