<?php
// POST /api/login.php {"name": "...", "password": "...", "remember": true|false}
//
// The site's own login (auth_attempt_login, as the login form in accesscontrol.php
// uses): the same answer for an unknown user and a wrong password, and "remember"
// is the site's Permanent Login (a one-year cookie). Answers the user, like me.php.
// 429 throttled (with Retry-After): too many failed logins; see php/auth.php.
include_once __DIR__ . '/_bootstrap.php';
include_once __DIR__ . '/../php/avatar.php';

api_start(['POST'], login: false);

$body = api_body();
$name = $body['name'] ?? null;
$password = $body['password'] ?? null;
$remember = $body['remember'] ?? false;
if ( ! is_string($name) || ! is_string($password) || ! is_bool($remember) ) {
  api_fail(400, 'bad_request', 'Send a user name, a password and remember (true or false).');
}

$login = auth_attempt_login($name, $password, $remember);
if ( $login['status'] === 'bad_credentials' ) {
  api_fail(401, 'bad_credentials', "That user name and password don't match.");
}
if ( $login['status'] === 'blocked' ) {
  api_fail(403, 'blocked', 'This user has been blocked from the Cassandra site.');
}
if ( $login['status'] === 'throttled' ) {
  header('Retry-After: ' . ($login['wait'] * 60));
  api_fail(429, 'throttled', auth_throttled_message($login['wait']));
}

$me = auth_user();
api_send(['id' => (int) $me['id'], 'name' => $me['name'], 'avatar' => avatar_url(avatar_current((int) $me['id']))]);
