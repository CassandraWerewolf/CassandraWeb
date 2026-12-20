-- Undoes 2026-12-posts-fulltext-drop.sql: puts the FULLTEXT index on Posts.text back.
--
-- Nothing uses the index, so you'd only need this if a future feature
-- wants full-text search of posts.
--
-- SLOW: MariaDB has to read every post (about 3.4 GB) and write about 2 GB of
-- index files, and Posts is locked against writes until it finishes, so the
-- post collector waits (reads keep working). Tested 2026-12-20 on the VM's
-- copy of the production data: 131 s. Prod's CPU is slower, so expect several
-- minutes there. Stop the scripts service first, run this when no game is
-- busy, and make sure the disk has at least 3 GB free.

ALTER TABLE Posts ADD FULLTEXT INDEX IF NOT EXISTS `text` (`text`);
