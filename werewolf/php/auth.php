<?php
// auth.php: the one copy of the login rules.
//
// Used by accesscontrol.php (every logged-in page), logout.php, the password
// pages, and later the mobile app's JSON API. Nothing here prints HTML: callers
// decide what to show.
//
// How a browser stays logged in:
//   - The cassy_auth cookie holds "selector.validator" (random). Remember_tokens
//     keeps the selector and a SHA-256 hash of the validator, never the validator.
//   - The PHP session remembers which token it belongs to ($_SESSION['auth_selector']).
//     Every page load looks that token up, so logging out or changing your password
//     ends the other sessions straight away.
//   - "Permanent Login": the cookie and the token last a year. Without it, the cookie
//     ends with the browser session (the token row expires after 30 days).
//
// Passwords are stored with password_hash(). Older formats are still accepted and
// replaced at the next login: plain MD5 (the old format) and "md5bcrypt$" (an MD5
// wrapped in bcrypt by bin/wrap_md5_passwords.php).
//
// The session must already be started (accesscontrol.php and logout.php do this).

include_once __DIR__ . '/db.php';

const AUTH_COOKIE = 'cassy_auth';
const AUTH_PERSISTENT_DAYS = 365;
const AUTH_SESSION_DAYS = 30;
const AUTH_WRAPPED_PREFIX = 'md5bcrypt$';

// --- Passwords --------------------------------------------------------------

function auth_hash_password(string $password): string {
  return password_hash($password, PASSWORD_DEFAULT);
}

/**
 * Check a password against Users.password.
 *
 * @return array{0: bool, 1: bool} [matches, should be re-hashed]
 */
function auth_verify_password(string $password, string $stored): array {
  if ( str_starts_with($stored, AUTH_WRAPPED_PREFIX) ) {
    return [password_verify(md5($password), substr($stored, strlen(AUTH_WRAPPED_PREFIX))), true];
  }
  if ( preg_match('/^[0-9a-f]{32}$/', $stored) ) {
    return [hash_equals($stored, md5($password)), true];
  }
  if ( str_starts_with($stored, '$') ) {
    $ok = password_verify($password, $stored);
    return [$ok, $ok && password_needs_rehash($stored, PASSWORD_DEFAULT)];
  }
  // 'none' (no password set yet) and anything unrecognised never match.
  return [false, false];
}

// --- Logging in and out ---------------------------------------------------

/**
 * Log in with a user name and password, as the login form does.
 *
 * Returns 'ok', 'bad_credentials' or 'blocked'. An unknown user and a wrong
 * password both give 'bad_credentials' and take about as long, so nobody can
 * find out which user names exist. A blocked (level 0) user is told so only
 * after giving the right password.
 *
 * @return array{status: 'ok'|'bad_credentials'|'blocked', uid: int|null}
 */
function auth_attempt_login(string $name, string $password, bool $remember): array {
  $result = db_query("select id, password, level from Users where name = ?", [$name]);
  $row = $result instanceof mysqli_result ? mysqli_fetch_assoc($result) : null;
  if ( ! $row ) {
    auth_hash_password($password); // same work as checking a real password
    return ['status' => 'bad_credentials', 'uid' => null];
  }

  [$ok, $rehash] = auth_verify_password($password, (string) $row['password']);
  if ( ! $ok ) {
    return ['status' => 'bad_credentials', 'uid' => null];
  }
  $uid = (int) $row['id'];
  if ( $row['level'] === '0' ) {
    return ['status' => 'blocked', 'uid' => null];
  }
  if ( $rehash ) {
    db_query("update Users set password = ? where id = ?", [auth_hash_password($password), $uid]);
  }

  auth_login($uid, $remember);
  return ['status' => 'ok', 'uid' => $uid];
}

/** Start a logged-in session for $uid and give this browser a token. */
function auth_login(int $uid, bool $persistent): void {
  session_regenerate_id(true); // a new session id, so an old one can't be reused
  unset($_SESSION['uid'], $_SESSION['pwd']);
  $_SESSION['auth_selector'] = auth_issue_token($uid, $persistent);
  // Clear out long-expired tokens now and then (cheap: indexed).
  db_query("delete from Remember_tokens where expires < now() - interval 1 day");
}

/** Log this browser out: its token, its cookies (new and old) and its session. */
function auth_logout(): void {
  $selector = $_SESSION['auth_selector'] ?? auth_cookie_parts()[0] ?? null;
  if ( is_string($selector) ) {
    db_query("delete from Remember_tokens where selector = ?", [$selector]);
  }
  auth_set_cookie('', time() - 3600);
  auth_clear_legacy_cookies();
  $_SESSION = [];
  session_regenerate_id(true);
}

/** Log $uid out everywhere. */
function auth_revoke_all(int $uid): void {
  db_query("delete from Remember_tokens where user_id = ?", [$uid]);
}

/**
 * After you change your own password: log out every other browser and device,
 * and keep this one logged in the way it was (Permanent Login or not).
 */
function auth_password_changed(int $uid): void {
  $persistent = false;
  if ( isset($_SESSION['auth_selector']) ) {
    $result = db_query("select persistent from Remember_tokens where selector = ?", [(string) $_SESSION['auth_selector']]);
    $row = $result instanceof mysqli_result ? mysqli_fetch_assoc($result) : null;
    $persistent = $row && $row['persistent'] == 1;
  }
  auth_revoke_all($uid);
  auth_login($uid, $persistent);
}

// --- Who is logged in -------------------------------------------------------

/**
 * The logged-in user, or null. Checks, in order: this session's token, the
 * cassy_auth cookie, and (until the old login is gone) the old session and cookies.
 *
 * @return array{id: int, name: string, level: string}|null
 */
function auth_current_user(): ?array {
  // 1. This session's token: one query per page, as the old password check was.
  if ( isset($_SESSION['auth_selector']) ) {
    $user = auth_user_for_selector((string) $_SESSION['auth_selector']);
    if ( $user ) {
      return $user;
    }
    // The token was revoked (logged out elsewhere, password changed) or expired.
    unset($_SESSION['auth_selector'], $_SESSION['uid']);
    auth_set_cookie('', time() - 3600);
    return null;
  }

  // 2. The cassy_auth cookie, in a new session (e.g. the browser was reopened).
  [$selector, $validator] = auth_cookie_parts();
  if ( $selector !== null && $validator !== null ) {
    $user = auth_user_for_selector($selector, $validator);
    if ( $user ) {
      session_regenerate_id(true);
      $_SESSION['auth_selector'] = $selector;
      return $user;
    }
    auth_set_cookie('', time() - 3600);
  }

  // 3. Logged in with the old code: upgrade quietly so nobody is logged out.
  return auth_upgrade_legacy_login();
}

// --- Tokens (internal) ------------------------------------------------------

/** Create a token row and set the cookie. Returns the selector. */
function auth_issue_token(int $uid, bool $persistent): string {
  $selector = bin2hex(random_bytes(8));   // 16 hex characters
  $validator = bin2hex(random_bytes(32)); // 64 hex characters
  $days = $persistent ? AUTH_PERSISTENT_DAYS : AUTH_SESSION_DAYS;
  db_query(
    "insert into Remember_tokens (user_id, selector, validator_hash, persistent, expires, created)
     values (?, ?, ?, ?, now() + interval ? day, now())",
    [$uid, $selector, hash('sha256', $validator), $persistent ? 1 : 0, $days],
  );
  auth_set_cookie($selector . '.' . $validator, $persistent ? time() + 86400 * AUTH_PERSISTENT_DAYS : 0);
  return $selector;
}

/**
 * The user a live token belongs to. With $validator (a cookie), the validator
 * must match too; without it (this session's own token), the selector is enough.
 *
 * @return array{id: int, name: string, level: string}|null
 */
function auth_user_for_selector(string $selector, ?string $validator = null): ?array {
  $result = db_query(
    "select u.id, u.name, u.level, t.validator_hash
       from Remember_tokens t join Users u on u.id = t.user_id
      where t.selector = ? and t.expires > now()",
    [$selector],
  );
  $row = $result instanceof mysqli_result ? mysqli_fetch_assoc($result) : null;
  if ( ! $row ) {
    return null;
  }
  if ( $validator !== null && ! hash_equals((string) $row['validator_hash'], hash('sha256', $validator)) ) {
    return null;
  }
  return ['id' => (int) $row['id'], 'name' => (string) $row['name'], 'level' => (string) $row['level']];
}

/** @return array{0: string|null, 1: string|null} [selector, validator] from the cookie */
function auth_cookie_parts(): array {
  $raw = $_COOKIE[AUTH_COOKIE] ?? '';
  if ( is_string($raw) && preg_match('/^([0-9a-f]{16})\.([0-9a-f]{64})$/', $raw, $m) ) {
    return [$m[1], $m[2]];
  }
  return [null, null];
}

function auth_set_cookie(string $value, int $expires): void {
  setcookie(AUTH_COOKIE, $value, [
    'expires'  => $expires,
    'path'     => '/',
    'secure'   => true,
    'httponly' => true,
    'samesite' => 'Lax',
  ]);
}

// --- The old login (TODO remove after 2027-12-01) ---------------------------
// The old code kept the password itself in $_SESSION['pwd'] and in the cassy_pwd
// cookie. Anyone still holding those is checked one last time and moved to a token.

/** @return array{id: int, name: string, level: string}|null */
function auth_upgrade_legacy_login(): ?array {
  if ( isset($_SESSION['uid'], $_SESSION['pwd']) ) {
    // A session from before the deploy: keep it for this browser session only.
    $uid = $_SESSION['uid'];
    $password = $_SESSION['pwd'];
    $persistent = false;
  } elseif ( isset($_COOKIE['cassy_uid'], $_COOKIE['cassy_pwd']) ) {
    // Old login cookies: those were set with "Permanent Login" or for the browser
    // session; we can't tell which, so keep them logged in, as they were.
    $uid = $_COOKIE['cassy_uid'];
    $password = $_COOKIE['cassy_pwd'];
    $persistent = true;
  } else {
    return null;
  }

  unset($_SESSION['uid'], $_SESSION['pwd']);
  auth_clear_legacy_cookies();
  if ( ! is_string($password) || ! is_numeric($uid) ) {
    return null;
  }

  $result = db_query("select id, name, password, level from Users where id = ?", [(int) $uid]);
  $row = $result instanceof mysqli_result ? mysqli_fetch_assoc($result) : null;
  if ( ! $row ) {
    return null;
  }
  [$ok, $rehash] = auth_verify_password($password, (string) $row['password']);
  if ( ! $ok ) {
    return null;
  }
  if ( $rehash ) {
    db_query("update Users set password = ? where id = ?", [auth_hash_password($password), (int) $row['id']]);
  }
  auth_login((int) $row['id'], $persistent);
  return ['id' => (int) $row['id'], 'name' => (string) $row['name'], 'level' => (string) $row['level']];
}

/** Expire cassy_uid and cassy_pwd under every domain the old code may have used. */
function auth_clear_legacy_cookies(): void {
  foreach ( ['cassy_uid', 'cassy_pwd'] as $name ) {
    if ( isset($_COOKIE[$name]) ) {
      setcookie($name, '', time() - 3600, '/', '', true, true);
      setcookie($name, '', time() - 3600, '/', '.cassandrawerewolf.com', false, true);
      setcookie($name, '', time() - 3600, '/', 'cassandrawerewolf.com', false, true);
    }
  }
}
?>
