<?php
// auth.php: the one copy of the login rules.
//
// Used by accesscontrol.php (every logged-in page), logout.php, the password
// pages, and later the mobile app's JSON API. Nothing here prints HTML: callers
// decide what to show.
//
// How a browser stays logged in (no PHP session; this is the site's only cookie):
//   - The __Host-cassy_auth cookie holds "selector.validator" (random). Remember_tokens
//     keeps the selector and a SHA-256 hash of the validator, never the validator.
//     The cookie carries them as hex; the table stores the bytes (BINARY(8) and
//     BINARY(32), rebuild migration 18), so the queries convert with unhex()/hex().
//     The __Host- prefix makes browsers accept it only over HTTPS, for this exact
//     host, on path /, so another subdomain can't set or overwrite it.
//   - Every page load looks the token up, so logging out or changing your password
//     ends the other logins straight away.
//   - "Permanent Login": the cookie and the token last a year. Without it, the cookie
//     ends with the browser session (the token row expires after 30 days).
//
// Passwords are stored with password_hash(). Older formats are still accepted and
// replaced at the next login: plain MD5 (the old format) and "md5bcrypt$" (an MD5
// wrapped in bcrypt by bin/wrap_md5_passwords.php).
//
// Password guessing is limited (php/throttle.php, Auth_attempts): after 10 failed
// logins from one IP, or 20 to one user from any IPs, within 15 minutes, logins
// from that IP or to that user are refused, even with the right password, until
// the oldest failure is 15 minutes old. Both ways of giving a password count: the
// login form and API (auth_attempt_login) and the old cassy_pwd cookie.

include_once __DIR__ . '/db.php';
include_once __DIR__ . '/bgg_cookie.php';
include_once __DIR__ . '/throttle.php';

const AUTH_COOKIE = '__Host-cassy_auth';
const AUTH_PERSISTENT_DAYS = 365;
const AUTH_SESSION_DAYS = 30;
const AUTH_WRAPPED_PREFIX = 'md5bcrypt$';
const AUTH_FAIL_MINUTES = 15;
const AUTH_FAIL_IP_LIMIT = 10;
const AUTH_FAIL_NAME_LIMIT = 20;

/** Who this request is logged in as, worked out once per request. */
final class AuthState {
  /** @var array{id: int, name: string, level: string}|null|false false = not checked yet */
  public static array|null|false $user = false;
  /** The selector of this browser's token, once known. */
  public static ?string $selector = null;
  /** The secret half of this browser's token (from the cookie, or just issued). Never stored. */
  public static ?string $validator = null;
}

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
 * Returns 'ok', 'bad_credentials', 'blocked' or 'throttled'. An unknown user and a
 * wrong password both give 'bad_credentials' and take about as long, so nobody can
 * find out which user names exist. A blocked (level 0) user is told so only
 * after giving the right password. 'throttled': too many failed logins (see the
 * top of this file); the password wasn't checked, and 'wait' says how many
 * minutes until it will be.
 *
 * @return array{status: 'ok'|'bad_credentials'|'blocked'|'throttled', uid: int|null, wait: int}
 */
function auth_attempt_login(string $name, string $password, bool $remember): array {
  $result = db_query("select id, name, password, level from Users where name = ?", [$name]);
  $row = $result instanceof mysqli_result ? mysqli_fetch_assoc($result) : null;
  $stored_name = $row ? (string) $row['name'] : null;
  $wait = auth_login_wait($stored_name);
  if ( $wait > 0 ) {
    return ['status' => 'throttled', 'uid' => null, 'wait' => $wait];
  }
  if ( ! $row ) {
    auth_hash_password($password); // same work as checking a real password
    auth_login_failed(null);
    return ['status' => 'bad_credentials', 'uid' => null, 'wait' => 0];
  }

  [$ok, $rehash] = auth_verify_password($password, (string) $row['password']);
  if ( ! $ok ) {
    auth_login_failed($stored_name);
    return ['status' => 'bad_credentials', 'uid' => null, 'wait' => 0];
  }
  $uid = (int) $row['id'];
  if ( $row['level'] === '0' ) {
    return ['status' => 'blocked', 'uid' => null, 'wait' => 0];
  }
  if ( $rehash ) {
    db_query("update Users set password = ? where id = ?", [auth_hash_password($password), $uid]);
  }

  auth_login($uid, $remember);
  // The owner got in: forget their failures from this IP.
  throttle_clear('login_fail', (string) $stored_name, throttle_ip());
  return ['status' => 'ok', 'uid' => $uid, 'wait' => 0];
}

/**
 * Minutes until a password may be checked again from this IP, and for this user
 * (as stored in Users; null for an unknown name). 0 = go ahead.
 */
function auth_login_wait(?string $stored_name): int {
  $ip = throttle_ip();
  $wait = throttle_wait('login_fail', 'ip', $ip, AUTH_FAIL_IP_LIMIT, AUTH_FAIL_MINUTES);
  if ( $stored_name !== null ) {
    $wait = max($wait, throttle_wait('login_fail', 'name', $stored_name, AUTH_FAIL_NAME_LIMIT, AUTH_FAIL_MINUTES));
  }
  return $wait;
}

/**
 * Count a failed login from this IP, and against the user (as stored in Users) when
 * the name exists. Unknown names count only against the IP, so the table never holds
 * whatever was typed.
 */
function auth_login_failed(?string $stored_name): void {
  throttle_record('login_fail', $stored_name, throttle_ip());
}

/** What to tell someone whose login was refused as 'throttled'. */
function auth_throttled_message(int $wait): string {
  return "Too many failed logins. Please wait " . throttle_minutes_text($wait) . " and try again.";
}

/**
 * Check the password of someone already logged in (as $uid), for example before they
 * change it. Counts towards the login limit like a login does, since anyone using a
 * logged-in browser could otherwise guess the password here.
 *
 * @return array{status: 'ok'|'wrong'|'throttled', wait: int}
 */
function auth_check_own_password(int $uid, string $password): array {
  $result = db_query("select name, password from Users where id = ?", [$uid]);
  $row = $result instanceof mysqli_result ? mysqli_fetch_assoc($result) : null;
  if ( ! $row ) {
    return ['status' => 'wrong', 'wait' => 0];
  }
  $name = (string) $row['name'];
  $wait = auth_login_wait($name);
  if ( $wait > 0 ) {
    return ['status' => 'throttled', 'wait' => $wait];
  }
  [$ok] = auth_verify_password($password, (string) $row['password']);
  if ( ! $ok ) {
    auth_login_failed($name);
    return ['status' => 'wrong', 'wait' => 0];
  }
  throttle_clear('login_fail', $name, throttle_ip());
  return ['status' => 'ok', 'wait' => 0];
}

// --- Rules for new passwords --------------------------------------------------
// At least 8 characters, no required mix of letters, digits or symbols (as current
// NIST advice says), nothing trimmed. At most 72 bytes, because bcrypt ignores the
// rest without saying so. Not the user name. Passwords made before these rules
// keep working; the rules apply only when a new password is chosen.

const AUTH_PASSWORD_MIN_CHARS = 8;
const AUTH_PASSWORD_MAX_BYTES = 72;

/** Why $password can't be $name's new password, or null when it can. */
function auth_password_problem(string $password, string $name): ?string {
  if ( mb_strlen($password, 'UTF-8') < AUTH_PASSWORD_MIN_CHARS ) {
    return "Your new password must be at least " . AUTH_PASSWORD_MIN_CHARS . " characters long.";
  }
  if ( strlen($password) > AUTH_PASSWORD_MAX_BYTES ) {
    return "Your new password is too long. Only the first " . AUTH_PASSWORD_MAX_BYTES
      . " bytes would count (72 plain letters, fewer with accents or emoji).";
  }
  if ( mb_strtolower($password, 'UTF-8') === mb_strtolower($name, 'UTF-8') ) {
    return "Your new password can't be your user name.";
  }
  return null;
}

/** Log this browser in as $uid: give it a token and remember the user for this request. */
function auth_login(int $uid, bool $persistent): void {
  AuthState::$selector = auth_issue_token($uid, $persistent);
  AuthState::$user = auth_user_for_selector(AuthState::$selector);
  auth_log_user(AuthState::$user);
  // Clear out long-expired tokens now and then (cheap: indexed).
  db_query("delete from Remember_tokens where expires < now() - interval 1 day");
}

/** Log this browser out: its token, its cookies (new and old) and its saved BGG password. */
function auth_logout(): void {
  $selector = AuthState::$selector ?? auth_cookie_parts()[0];
  if ( is_string($selector) ) {
    db_query("delete from Remember_tokens where selector = unhex(?)", [$selector]);
  }
  auth_set_cookie('', time() - 3600);
  auth_clear_legacy_cookies();
  bgg_forget_password();
  AuthState::$user = null;
  AuthState::$selector = null;
  AuthState::$validator = null;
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
  if ( AuthState::$selector !== null ) {
    $result = db_query("select persistent from Remember_tokens where selector = unhex(?)", [AuthState::$selector]);
    $row = $result instanceof mysqli_result ? mysqli_fetch_assoc($result) : null;
    $persistent = $row && $row['persistent'] == 1;
  }
  auth_revoke_all($uid);
  auth_login($uid, $persistent);
}

// --- Who is logged in -------------------------------------------------------

/**
 * The logged-in user, or null. The first call in a request checks the cookie
 * (one indexed query); later calls reuse the answer. Until the old login is
 * gone, the old cassy_uid / cassy_pwd cookies are also accepted once.
 *
 * @return array{id: int, name: string, level: string}|null
 */
function auth_user(): ?array {
  if ( AuthState::$user !== false ) {
    return AuthState::$user;
  }
  AuthState::$user = null;

  [$selector, $validator] = auth_cookie_parts();
  if ( $selector !== null && $validator !== null ) {
    $user = auth_user_for_selector($selector, $validator);
    if ( $user ) {
      AuthState::$selector = $selector;
      AuthState::$validator = $validator;
      auth_log_user($user);
      return AuthState::$user = $user;
    }
    // Revoked (logged out elsewhere, password changed), expired, or forged.
    auth_set_cookie('', time() - 3600);
  }

  // Logged in with the old code: upgrade quietly so nobody is logged out.
  AuthState::$user = auth_upgrade_legacy_login();
  auth_log_user(AuthState::$user);
  return AuthState::$user;
}

/**
 * Put the logged-in user's id in Apache's access log (%{cassy_uid}n in
 * php/logging.conf), for traffic analysis. Only the id: never the token.
 * apache_note() exists only under Apache's PHP module, not in the scripts container.
 */
function auth_log_user(?array $user): void {
  if ( $user !== null && function_exists('apache_note') ) {
    apache_note('cassy_uid', (string) $user['id']);
  }
}

/**
 * A secret only this browser's login cookie holds (its validator), for deriving
 * per-login values such as the CSRF token (php/csrf.php). Null when not logged in.
 * Call auth_user() first.
 */
function auth_browser_secret(): ?string {
  return AuthState::$user ? AuthState::$validator : null;
}

// --- Tokens (internal) ------------------------------------------------------

/** Create a token row and set the cookie. Returns the selector. */
function auth_issue_token(int $uid, bool $persistent): string {
  $selector = bin2hex(random_bytes(8));   // 16 hex characters
  $validator = bin2hex(random_bytes(32)); // 64 hex characters
  $days = $persistent ? AUTH_PERSISTENT_DAYS : AUTH_SESSION_DAYS;
  db_query(
    "insert into Remember_tokens (user_id, selector, validator_hash, persistent, expires, created)
     values (?, unhex(?), unhex(?), ?, now() + interval ? day, now())",
    [$uid, $selector, hash('sha256', $validator), $persistent ? 1 : 0, $days],
  );
  auth_set_cookie($selector . '.' . $validator, $persistent ? time() + 86400 * AUTH_PERSISTENT_DAYS : 0);
  AuthState::$validator = $validator;
  return $selector;
}

/**
 * The user a live token belongs to. With $validator (from the cookie), the
 * validator must match too; without it (a token just issued), the selector is enough.
 *
 * @return array{id: int, name: string, level: string}|null
 */
function auth_user_for_selector(string $selector, ?string $validator = null): ?array {
  $result = db_query(
    "select u.id, u.name, u.level, lower(hex(t.validator_hash)) validator_hash
       from Remember_tokens t join Users u on u.id = t.user_id
      where t.selector = unhex(?) and t.expires > now()",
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
// The old code kept the password itself in the cassy_pwd cookie (with cassy_uid),
// set on every login. Anyone still holding those is checked one last time and
// moved to a token. Old PHP sessions need no upgrade: a deploy replaces the
// container, and the session files with it.

/** @return array{id: int, name: string, level: string}|null */
function auth_upgrade_legacy_login(): ?array {
  if ( ! isset($_COOKIE['cassy_uid'], $_COOKIE['cassy_pwd']) ) {
    return null;
  }
  $uid = $_COOKIE['cassy_uid'];
  $password = $_COOKIE['cassy_pwd'];
  auth_clear_legacy_cookies();
  if ( ! is_string($password) || ! is_string($uid) || ! ctype_digit($uid) ) {
    return null;
  }

  $result = db_query("select id, name, password, level from Users where id = ?", [(int) $uid]);
  $row = $result instanceof mysqli_result ? mysqli_fetch_assoc($result) : null;
  // These cookies can be sent by hand, so they count towards the login limit too.
  // A refused one is just ignored: the page shows the login form.
  $stored_name = $row ? (string) $row['name'] : null;
  if ( auth_login_wait($stored_name) > 0 ) {
    return null;
  }
  if ( ! $row ) {
    auth_login_failed(null);
    return null;
  }
  [$ok, $rehash] = auth_verify_password($password, (string) $row['password']);
  if ( ! $ok ) {
    auth_login_failed($stored_name);
    return null;
  }
  throttle_clear('login_fail', (string) $stored_name, throttle_ip());
  if ( $rehash ) {
    db_query("update Users set password = ? where id = ?", [auth_hash_password($password), (int) $row['id']]);
  }
  // The old cookies were set with "Permanent Login" or for the browser session;
  // we can't tell which, so keep them logged in, as they were.
  auth_login((int) $row['id'], true);
  return AuthState::$user;
}

/**
 * Expire the old login cookies: cassy_uid and cassy_pwd under every domain the
 * old code may have used, and the PHP session cookie the site no longer uses.
 */
function auth_clear_legacy_cookies(): void {
  foreach ( ['cassy_uid', 'cassy_pwd'] as $name ) {
    if ( isset($_COOKIE[$name]) ) {
      setcookie($name, '', time() - 3600, '/', '', true, true);
      setcookie($name, '', time() - 3600, '/', '.cassandrawerewolf.com', false, true);
      setcookie($name, '', time() - 3600, '/', 'cassandrawerewolf.com', false, true);
    }
  }
  if ( isset($_COOKIE['PHPSESSID']) ) {
    setcookie('PHPSESSID', '', time() - 3600, '/');
  }
}
?>