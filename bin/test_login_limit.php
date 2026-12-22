<?php
// test_login_limit.php: the limit on failed logins (php/auth.php, php/throttle.php),
// run in the dev VM:
//   docker compose exec -T web php /opt/werewolf/test_login_limit.php
//
// It makes a throwaway user, then logs in over HTTPS through all three ways a
// password can be given: the mobile API (/api/login.php), the site's login form
// (POST with login=...), and the old cassy_uid/cassy_pwd cookies. The user, its
// logins and the Auth_attempts rows it made are deleted at the end, even after a
// failure. CASSY_ROOT and CASSY_URL: see api_test_lib.php.

include_once __DIR__ . '/api_test_lib.php';
include_once "$root/php/auth.php";

echo "Login limit ($base)\n";

const NAME = 'zzLoginLimitTest';
const PASSWORD = 'right-horse-battery';
// Other people's addresses (TEST-NET-1, never routed), for failures from elsewhere.
const ELSEWHERE = ['192.0.2.10', '192.0.2.11'];

$my_ip = null;

function cleanup(): void {
  global $my_ip;
  $user = one('select id from Users where name = ?', [NAME]);
  if ( $user ) {
    db_query('delete from Remember_tokens where user_id = ?', [(int) $user['id']]);
    db_query('delete from Users where id = ?', [(int) $user['id']]);
  }
  db_query("delete from Auth_attempts where kind = 'login_fail' and (name = ? or ip in (inet6_aton(?), inet6_aton(?)))",
           [NAME, ELSEWHERE[0], ELSEWHERE[1]]);
  if ( $my_ip !== null ) {
    db_query("delete from Auth_attempts where kind = 'login_fail' and ip = inet6_aton(?)", [$my_ip]);
  }
}
cleanup();
register_shutdown_function('cleanup');

db_query("insert into Users set name = ?, password = ?, level = '3'", [NAME, auth_hash_password(PASSWORD)]);
$uid = (int) one('select id from Users where name = ?', [NAME])['id'];

/** POST /api/login.php. @return array{0: int, 1: mixed, 2: string} status, JSON, Retry-After */
function api_login(string $name, string $password): array {
  global $base;
  $context = stream_context_create([
    'http' => ['method' => 'POST', 'ignore_errors' => true, 'timeout' => 60,
               'header' => "X-Cassy-Request: 1\r\nContent-Type: application/json",
               'content' => json_encode(['name' => $name, 'password' => $password, 'remember' => false])],
    'ssl' => ['verify_peer' => false, 'verify_peer_name' => false],
  ]);
  $raw = (string) @file_get_contents("$base/api/login.php", false, $context);
  $headers = http_get_last_response_headers() ?? [];
  $status = isset($headers[0]) && preg_match('/ (\d{3})/', $headers[0], $m) ? (int) $m[1] : 0;
  $retry = '';
  foreach ( $headers as $h ) {
    if ( stripos($h, 'Retry-After:') === 0 ) {
      $retry = trim(substr($h, 12));
    }
  }
  return [$status, json_decode($raw, true), $retry];
}

/** The site's login form, posted to /password.php (a page that needs a login). */
function form_login(string $name, string $password): array {
  return call('/password.php', null, 'POST', http_build_query(['uname' => $name, 'pwd' => $password, 'login' => 'Log In']),
              [], 'application/x-www-form-urlencoded');
}

/** /password.php with the old login cookies. */
function legacy_login(int $uid, string $password): array {
  return call('/password.php', null, 'GET', null, ['Cookie: cassy_uid=' . $uid . '; cassy_pwd=' . rawurlencode($password)]);
}

function fails(string $where, array $params): int {
  return (int) one("select count(*) n from Auth_attempts where kind = 'login_fail' and $where", $params)['n'];
}

function add_fails(int $n, ?string $name, string $ip): void {
  for ( $i = 0; $i < $n; $i++ ) {
    db_query("insert into Auth_attempts (kind, name, ip, created) values ('login_fail', ?, inet6_aton(?), now() - interval 1 minute)", [$name, $ip]);
  }
}

function tokens(int $uid): int {
  return (int) one('select count(*) n from Remember_tokens where user_id = ?', [$uid])['n'];
}

// --- The limit from one IP (10 in 15 minutes) --------------------------------------
echo "\nFrom one IP\n";
[$s, $j] = api_login(NAME, 'wrong');
check('wrong password: 401 bad_credentials', $s === 401 && ($j['error'] ?? '') === 'bad_credentials', "got $s");
$my_ip = (string) one("select inet6_ntoa(ip) ip from Auth_attempts where kind = 'login_fail' and name = ? order by id desc limit 1", [NAME])['ip'];
check("the failure is recorded against the user and this IP ($my_ip)", fails('name = ? and ip = inet6_aton(?)', [NAME, $my_ip]) === 1);
[$s] = api_login('zz-no-such-user-' . bin2hex(random_bytes(3)), 'wrong');
check('unknown user: 401', $s === 401);
check('an unknown name is recorded without the name', fails('name is null and ip = inet6_aton(?)', [$my_ip]) === 1);
for ( $i = 3; $i <= 10; $i++ ) {
  api_login(NAME, 'wrong');
}
check('10 failures recorded', fails('ip = inet6_aton(?)', [$my_ip]) === 10);
[$s, $j, $retry] = api_login(NAME, 'wrong');
check('11th try: 429 throttled', $s === 429 && ($j['error'] ?? '') === 'throttled', "got $s " . json_encode($j));
check('with a message in minutes', str_contains((string) ($j['message'] ?? ''), 'minutes'), (string) ($j['message'] ?? ''));
check('and Retry-After in seconds (15 min at most)', ctype_digit($retry) && (int) $retry > 0 && (int) $retry <= 900, "Retry-After: $retry");
check('a refused try is not recorded', fails('ip = inet6_aton(?)', [$my_ip]) === 10);
[$s] = api_login(NAME, PASSWORD);
check('the right password is refused too: 429', $s === 429, "got $s");
[$s] = api_login('Beowulf', 'wrong');
check('so is any other user from this IP: 429', $s === 429, "got $s");
[$s, , $raw] = form_login(NAME, PASSWORD);
check('the site login form: 429 "Too Many Logins"', $s === 429 && str_contains($raw, 'Too Many Logins'), "got $s");
[$s, , $raw] = legacy_login($uid, PASSWORD);
check('old cookies with the right password: ignored (login form)', str_contains($raw, 'Login Required') && tokens($uid) === 0, "got $s");

db_query("update Auth_attempts set created = created - interval 15 minute where kind = 'login_fail' and ip = inet6_aton(?)", [$my_ip]);
[$s] = api_login(NAME, PASSWORD);
check('15 minutes later: the right password works (200)', $s === 200, "got $s");
check("and clears the user's failures from this IP", fails('name = ? and ip = inet6_aton(?)', [NAME, $my_ip]) === 0);
check('but not the unknown-name failure', fails('name is null and ip = inet6_aton(?)', [$my_ip]) === 1);

// --- The limit for one user from many IPs (20 in 15 minutes) -----------------------
echo "\nOne user, many IPs\n";
db_query("delete from Auth_attempts where kind = 'login_fail' and ip = inet6_aton(?)", [$my_ip]);
db_query('delete from Remember_tokens where user_id = ?', [$uid]);
add_fails(10, NAME, ELSEWHERE[0]);
add_fails(9, NAME, ELSEWHERE[1]);
[$s] = api_login(NAME, 'wrong');
check('19 failures from elsewhere, 1 from here: still 401', $s === 401, "got $s");
[$s] = api_login(NAME, PASSWORD);
check('after 20: the right password is refused (429)', $s === 429, "got $s");
[$s] = api_login('zz-no-such-user', 'wrong');
check('other names from this IP still get an answer (401)', $s === 401, "got $s");
[$s, , $raw] = form_login(strtolower(NAME), PASSWORD);
check('any spelling of the name counts (form: 429)', $s === 429, "got $s");
[$s, , $raw] = legacy_login($uid, PASSWORD);
check('old cookies: ignored', str_contains($raw, 'Login Required') && tokens($uid) === 0);
db_query("delete from Auth_attempts where kind = 'login_fail' and (name = ? or ip = inet6_aton(?))", [NAME, $my_ip]);

// --- The form and the old cookies count failures too ------------------------------
echo "\nThe form and the old cookies\n";
[$s, , $raw] = form_login(NAME, 'wrong');
check('form, wrong password: Access Denied', str_contains($raw, 'Access Denied'), "got $s");
[$s, , $raw] = legacy_login($uid, 'wrong');
check('old cookies, wrong password: login form', str_contains($raw, 'Login Required'));
check('both were recorded', fails('name = ? and ip = inet6_aton(?)', [NAME, $my_ip]) === 2);
[$s, , $raw] = legacy_login($uid, PASSWORD);
check('old cookies, right password: logged in', str_contains($raw, 'Change Password') && tokens($uid) === 1);
check('and the failures are cleared', fails('name = ? and ip = inet6_aton(?)', [NAME, $my_ip]) === 0);
[$s] = form_login(NAME, PASSWORD);
check('form, right password: 303 to the page', $s === 303, "got $s");

finish();
