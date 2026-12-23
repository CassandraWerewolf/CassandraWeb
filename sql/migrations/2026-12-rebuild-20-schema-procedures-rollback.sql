-- Rollback of rebuild migration 20: drop Schema_procedures. Run as root.
-- The routines it recorded stay installed; the next deploy re-creates every
-- one of them (it has no checksums to compare with).

DROP TABLE IF EXISTS `Schema_procedures`;
