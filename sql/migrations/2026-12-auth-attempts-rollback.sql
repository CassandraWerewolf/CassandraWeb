-- Undo 2026-12-auth-attempts.sql. Deploy the code without the sign-up cooldown first:
-- signup.php fails while the table is missing.

DROP TABLE IF EXISTS Auth_attempts;
