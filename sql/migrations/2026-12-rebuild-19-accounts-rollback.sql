-- Rollback of rebuild migration 19: drop the six cassy_ accounts. Run as root.
--
-- A procedure, function, trigger, view or event whose DEFINER is cassy_owner
-- fails once that account is gone, so this stops if any still exists: drop
-- those first (or don't roll back).

SET NAMES utf8mb4 COLLATE utf8mb4_uca1400_ai_ci;

DELIMITER //
BEGIN NOT ATOMIC
  IF EXISTS (SELECT 1 FROM information_schema.ROUTINES WHERE DEFINER = 'cassy_owner@localhost')
     OR EXISTS (SELECT 1 FROM information_schema.TRIGGERS WHERE DEFINER = 'cassy_owner@localhost')
     OR EXISTS (SELECT 1 FROM information_schema.VIEWS WHERE DEFINER = 'cassy_owner@localhost')
     OR EXISTS (SELECT 1 FROM information_schema.EVENTS WHERE DEFINER = 'cassy_owner@localhost') THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Objects still run as cassy_owner: drop them before rolling back migration 19.';
  END IF;
END //
DELIMITER ;

DROP USER IF EXISTS `cassy_owner`@`localhost`, `cassy_guest`@`%`, `cassy_player`@`%`,
                    `cassy_staff`@`%`, `cassy_admin`@`%`, `cassy_jobs`@`%`;

SELECT COUNT(*) AS `cassy_ accounts left (want 0)` FROM mysql.user WHERE User LIKE 'cassy\_%';
