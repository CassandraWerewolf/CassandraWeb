<?php
// throttle.php: limits on how often something may happen, for one name or from one
// connection (IP), counted in the Auth_attempts table. signup.php uses it so nobody can
// keep resetting a player's password and filling their GeekMail; auth.php uses it to
// limit password guessing.
// Rows older than one day are deleted as new ones are written.

include_once __DIR__ . "/db.php";

/** The visitor's IP. Apache sets it from Cloudflare's CF-Connecting-IP (php/remoteip.conf). */
function throttle_ip(): string {
  return (string) ($_SERVER['REMOTE_ADDR'] ?? '');
}

/**
 * How long to wait before another $kind attempt for this name or from this IP.
 *
 * $by is 'name' or 'ip'. Allowed when fewer than $limit attempts were recorded in the
 * last $minutes; then this returns 0. Otherwise it returns the whole minutes (at least
 * 1) until the oldest of those attempts is more than $minutes old.
 */
function throttle_wait(string $kind, string $by, string $value, int $limit, int $minutes): int {
  $match = $by === 'ip' ? "ip = inet6_aton(?)" : "name = ?";
  $result = db_query(
    "select count(*), timestampdiff(second, now(), min(created) + interval ? minute)
       from Auth_attempts
      where kind = ? and $match and created > now() - interval ? minute",
    [$minutes, $kind, $value, $minutes]
  );
  $row = $result instanceof mysqli_result ? mysqli_fetch_row($result) : null;
  if ( ! $row || (int) $row[0] < $limit ) {
    return 0;
  }
  return max(1, (int) ceil(((int) $row[1]) / 60));
}

/** Record one $kind attempt for a name and/or from an IP (null when it doesn't apply). */
function throttle_record(string $kind, ?string $name, ?string $ip): void {
  db_query("delete from Auth_attempts where created < now() - interval 1 day");
  db_query(
    "insert into Auth_attempts (kind, name, ip, created) values (?, ?, inet6_aton(?), now())",
    [$kind, $name, $ip]
  );
}

/** Forget the $kind attempts for this name from this IP (after the owner proved who they are). */
function throttle_clear(string $kind, string $name, string $ip): void {
  db_query("delete from Auth_attempts where kind = ? and name = ? and ip = inet6_aton(?)", [$kind, $name, $ip]);
}

/** "1 minute" or "N minutes". */
function throttle_minutes_text(int $minutes): string {
  return $minutes === 1 ? "1 minute" : "$minutes minutes";
}
