<?php
// api_test_lib.php: shared by the mobile API test scripts (test_api_chat.php,
// test_api_chat_write.php), which run in the dev VM against the real data.
//
// They log in as real users with temporary tokens and call the API over HTTPS.
// Test logins last exactly TEST_LOGIN_SECONDS (the site's own last 30 or 365
// days), so this file deletes them when a script starts and when it finishes,
// including ones left by a run that was cut short.
//
// CASSY_ROOT: the site's code (default /var/www/html). CASSY_URL: where it is
// served (default https://localhost; the VM's certificate isn't checked).
//
// Users.level is a number, 0-3 (rebuild migration 17; it was an enum of the
// strings '0'-'3', where level = 0 compared the enum's position).

$root = getenv('CASSY_ROOT') ?: '/var/www/html';
$base = rtrim(getenv('CASSY_URL') ?: 'https://localhost', '/');
include_once "$root/php/db.php";
dbConnect();

const TEST_LOGIN_SECONDS = 3601;
const DELETE_TEST_LOGINS = 'delete from Remember_tokens where persistent = 0 and timestampdiff(second, created, expires) = ' . TEST_LOGIN_SECONDS;
db_query(DELETE_TEST_LOGINS);
register_shutdown_function(fn() => db_query(DELETE_TEST_LOGINS));

$pass = 0;
$fail = 0;

function check(string $label, bool $ok, string $detail = ''): bool {
  global $pass, $fail;
  $ok ? $pass++ : $fail++;
  printf("  %s  %s%s\n", $ok ? 'ok  ' : 'FAIL', $label, $ok || $detail === '' ? '' : "\n        $detail");
  return $ok;
}

/** Print the totals and exit 1 if anything failed. */
function finish(): never {
  global $pass, $fail;
  printf("\n%d passed, %d failed\n", $pass, $fail);
  exit($fail ? 1 : 0);
}

/** @return list<array<string, mixed>> */
function rows(string $sql, array $params = []): array {
  $result = db_query($sql, $params);
  $out = [];
  while ( $result instanceof mysqli_result && ($row = mysqli_fetch_assoc($result)) ) {
    $out[] = $row;
  }
  return $out;
}

function one(string $sql, array $params = []): ?array {
  return rows($sql, $params)[0] ?? null;
}

/** A login cookie for $uid, made the way php/auth.php makes them. */
function login_as(int $uid): string {
  $selector = bin2hex(random_bytes(8));
  $validator = bin2hex(random_bytes(32));
  db_query("insert into Remember_tokens (user_id, selector, validator_hash, persistent, expires, created)
            values (?, unhex(?), unhex(?), 0, now() + interval ? second, now())", [$uid, $selector, hash('sha256', $validator), TEST_LOGIN_SECONDS]);
  return "$selector.$validator";
}

/**
 * Call the site. $body: an array is sent as JSON, a string as is (with
 * $content_type). $headers replaces the default X-Cassy-Request: 1.
 *
 * @return array{0: int, 1: mixed, 2: string} status, decoded JSON, raw body
 */
function call(string $path, ?string $cookie, string $method = 'GET', array|string|null $body = null,
              ?array $headers = null, string $content_type = 'application/json'): array {
  global $base;
  $headers ??= ['X-Cassy-Request: 1'];
  if ( $cookie !== null ) {
    $headers[] = "Cookie: __Host-cassy_auth=$cookie";
  }
  $http = ['method' => $method, 'ignore_errors' => true, 'timeout' => 60];
  if ( $body !== null ) {
    $http['content'] = is_array($body) ? json_encode($body) : $body;
    $headers[] = "Content-Type: $content_type";
  }
  $http['header'] = implode("\r\n", $headers);
  $context = stream_context_create(['http' => $http, 'ssl' => ['verify_peer' => false, 'verify_peer_name' => false]]);
  $raw = (string) @file_get_contents($base . $path, false, $context);
  $status = isset($http_response_header[0]) && preg_match('/ (\d{3})/', $http_response_header[0], $m) ? (int) $m[1] : 0;
  return [$status, json_decode($raw, true), $raw];
}

/** Every key anywhere in $data. */
function all_keys(mixed $data): array {
  if ( ! is_array($data) ) {
    return [];
  }
  $keys = [];
  foreach ( $data as $k => $v ) {
    if ( is_string($k) ) {
      $keys[$k] = true;
    }
    $keys += array_flip(all_keys($v));
  }
  return array_keys($keys);
}

/** No user ids and no hidden-member marker anywhere in an answer. */
function no_ids_check(string $who, string $raw): void {
  $bad_keys = array_intersect(all_keys(json_decode($raw, true)), ['user_id', 'uid', 'original_id']);
  check("$who: no user ids", $bad_keys === [], 'keys: ' . implode(', ', $bad_keys));
  check("$who: no hidden-member marker", ! str_contains($raw, 'invis'));
}
