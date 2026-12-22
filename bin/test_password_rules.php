<?php
// test_password_rules.php: the rules for new passwords and the change-password page
// (auth_password_problem and auth_check_own_password in php/auth.php, password.php),
// run in the dev VM:
//   docker compose exec -T web php /opt/werewolf/test_password_rules.php
//
// It makes a throwaway user and changes its password through password.php over
// HTTPS. The user, its logins and the Auth_attempts rows it made are deleted at the
// end, even after a failure. CASSY_ROOT and CASSY_URL: see api_test_lib.php.

include_once __DIR__ . '/api_test_lib.php';
include_once "$root/php/auth.php";

echo "Password rules ($base)\n";

const NAME = 'zzPasswordTest';
const OLD = 'old-horse-battery';

$my_ip = null;

function cleanup(): void {
  global $my_ip;
  $user = one('select id from Users where name = ?', [NAME]);
  if ( $user ) {
    db_query('delete from Remember_tokens where user_id = ?', [(int) $user['id']]);
    db_query('delete from Users where id = ?', [(int) $user['id']]);
  }
  db_query("delete from Auth_attempts where kind = 'login_fail' and name = ?", [NAME]);
  if ( $my_ip !== null ) {
    db_query("delete from Auth_attempts where kind = 'login_fail' and ip = inet6_aton(?)", [$my_ip]);
  }
}
cleanup();
register_shutdown_function('cleanup');

db_query("insert into Users set name = ?, password = ?, level = '3'", [NAME, auth_hash_password(OLD)]);
$uid = (int) one('select id from Users where name = ?', [NAME])['id'];

function stored(): string {
  global $uid;
  return (string) one('select password from Users where id = ?', [$uid])['password'];
}

// --- The rule itself ---------------------------------------------------------------
echo "\nauth_password_problem\n";
$cases = [
  ['empty', '', 'at least 8'],
  ['7 characters', 'abcdefg', 'at least 8'],
  ['8 characters', 'abcdefgh', null],
  ['7 accented letters (14 bytes)', 'ééééééé', 'at least 8'],
  ['8 accented letters', 'éééééééé', null],
  ['spaces count, nothing trimmed', '   a    ', null],
  ['exactly 72 bytes', str_repeat('a', 72), null],
  ['73 bytes', str_repeat('a', 73), 'too long'],
  ['37 accented letters (74 bytes)', str_repeat('é', 37), 'too long'],
  ['the user name', NAME, 'user name'],
  ['the user name in other case', strtoupper(NAME), 'user name'],
];
foreach ( $cases as [$label, $password, $expect] ) {
  $problem = auth_password_problem($password, NAME);
  $ok = $expect === null ? $problem === null : $problem !== null && str_contains($problem, $expect);
  check("$label: " . ($expect === null ? 'allowed' : "refused ($expect)"), $ok, (string) $problem);
}

// --- The page ----------------------------------------------------------------------
echo "\npassword.php\n";
$login = login_as($uid);

/** POST the change form as the test user. */
function change(string $current, string $new, ?string $confirm = null): string {
  global $login;
  return call('/password.php', $login, 'POST',
              http_build_query(['current' => $current, 'password1' => $new, 'password2' => $confirm ?? $new, 'newPass' => 'Change']),
              ['X-Cassy-Request: 1'], 'application/x-www-form-urlencoded')[2];
}

$form = call('/password.php', $login)[2];
check('the form asks for the current password', str_contains($form, "name='current'"));
check('and says the rule', str_contains($form, 'At least 8 characters, and not your user name.'));

$before = stored();
check('too short: refused', str_contains(change(OLD, 'short'), 'at least 8') && stored() === $before);
check('the user name: refused', str_contains(change(OLD, NAME), 'user name') && stored() === $before);
check('boxes differ: refused', str_contains(change(OLD, 'new-horse-battery', 'other-horse'), 'do not match') && stored() === $before);
check('wrong current password: refused', str_contains(change('nope-nope-nope', 'new-horse-battery'), 'current password is wrong') && stored() === $before);

$my_ip = (string) (one("select inet6_ntoa(ip) ip from Auth_attempts where kind = 'login_fail' and name = ? order by id desc limit 1", [NAME])['ip'] ?? '');
check("a wrong current password counts towards the login limit ($my_ip)", $my_ip !== '');

for ( $i = 0; $i < 9; $i++ ) {
  db_query("insert into Auth_attempts (kind, name, ip, created) values ('login_fail', null, inet6_aton(?), now())", [$my_ip]);
}
check('after 10 failures from this IP: even the right current password is refused',
      str_contains(change(OLD, 'new-horse-battery'), 'Too many failed logins') && stored() === $before);
db_query("delete from Auth_attempts where kind = 'login_fail' and ip = inet6_aton(?)", [$my_ip]);

$raw = change(OLD, 'new-horse-battery');
check('right current password, good new one: changed', str_contains($raw, 'Password Succesfully Changed') && stored() !== $before);
[$s] = call('/api/login.php', null, 'POST', ['name' => NAME, 'password' => 'new-horse-battery', 'remember' => false]);
check('the new password logs in (200)', $s === 200, "got $s");
[$s] = call('/api/login.php', null, 'POST', ['name' => NAME, 'password' => OLD, 'remember' => false]);
check('the old one no longer does (401)', $s === 401, "got $s");

finish();
