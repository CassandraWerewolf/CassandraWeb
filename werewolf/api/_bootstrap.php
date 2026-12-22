<?php
// api/_bootstrap.php: shared start of every JSON endpoint for the mobile app.
//
// Each endpoint begins with:
//   include_once __DIR__ . '/_bootstrap.php';
//   $me = api_start(['GET']);            // or api_start(['POST'], login: false)
//
// The rules are the main site's, not a second copy:
//   - login: php/auth.php (the one __Host-cassy_auth cookie, no PHP session);
//   - CSRF: php/csrf.php. Every request that changes data is a non-GET request and
//     carries "X-Cassy-Request: 1". Another site can't add that header without
//     CORS permission, which Cassy never gives, so no token is needed;
//   - permissions: the same functions the pages call (php/permissions.php ...).
//
// Answers are always JSON, never the site's HTML pages:
//   200 the data; 400 bad_request; 401 logged_out / bad_credentials / blocked;
//   403 forbidden / blocked; 405 method_not_allowed; 429 throttled (with Retry-After);
//   500 server_error.
// Error bodies are {"error": "<reason>", "message": "<for people>"}.

include_once __DIR__ . '/../php/db.php';
include_once __DIR__ . '/../php/auth.php';
include_once __DIR__ . '/../php/csrf.php';

/** Send $data as JSON and stop. */
function api_send(mixed $data, int $status = 200): never {
  http_response_code($status);
  echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
  exit;
}

/** Refuse the request with a JSON error and stop. */
function api_fail(int $status, string $reason, string $message): never {
  api_send(['error' => $reason, 'message' => $message], $status);
}

/**
 * The JSON body as an array ([] when there is none). PHP fills $_POST only for
 * form-encoded POSTs, so the API reads php://input for every method.
 */
function api_body(): array {
  static $body = null;
  if ( $body === null ) {
    $raw = (string) file_get_contents('php://input');
    $body = [];
    if ( trim($raw) !== '' ) {
      $decoded = json_decode($raw, true);
      if ( ! is_array($decoded) ) {
        api_fail(400, 'bad_request', 'The request body must be a JSON object.');
      }
      $body = $decoded;
    }
  }
  return $body;
}

/**
 * Start an endpoint: JSON headers, allowed methods, the CSRF check for writes,
 * the database, and (unless $login is false) the logged-in user.
 *
 * @param list<string> $methods the HTTP methods this endpoint accepts
 * @return array{id: int, name: string, level: string}|null the user (null only when $login is false and nobody is logged in)
 */
function api_start(array $methods, bool $login = true): ?array {
  header('Content-Type: application/json; charset=utf-8');
  header('Cache-Control: no-store');

  set_exception_handler(function (Throwable $e): void {
    error_log('API: ' . ($_SERVER['SCRIPT_NAME'] ?? '') . ': ' . $e);
    if ( ! headers_sent() ) {
      header('Content-Type: application/json; charset=utf-8');
    }
    http_response_code(500);
    echo '{"error":"server_error","message":"Something went wrong. Please try again."}';
  });

  $method = $_SERVER['REQUEST_METHOD'] ?? '';
  if ( ! in_array($method, $methods, true) ) {
    header('Allow: ' . implode(', ', $methods));
    api_fail(405, 'method_not_allowed', 'This request method is not allowed here.');
  }

  // Writes (and login/logout) must come from Cassy's own JavaScript.
  if ( $method !== 'GET' ) {
    if ( csrf_is_cross_site() ) {
      error_log('CSRF: refused ' . $method . ' ' . ($_SERVER['SCRIPT_NAME'] ?? '') . ': cross-site request');
      api_fail(403, 'forbidden', 'For your safety this request was not carried out.');
    }
    if ( ($_SERVER[CSRF_HEADER] ?? '') !== '1' ) {
      error_log('CSRF: refused ' . $method . ' ' . ($_SERVER['SCRIPT_NAME'] ?? '') . ': missing X-Cassy-Request');
      api_fail(403, 'forbidden', 'For your safety this request was not carried out.');
    }
  }

  dbConnect();

  $user = auth_user();
  // Blocked after logging in (an admin set level 0): log out, as the site does.
  if ( $user !== null && $user['level'] === '0' ) {
    auth_logout();
    api_fail(401, 'blocked', 'This user has been blocked from the Cassandra site.');
  }
  if ( $user === null && $login ) {
    api_fail(401, 'logged_out', 'Please log in.');
  }
  // The site's permission checks (php/permissions.php) read the logged-in user
  // from $uid and $level, as php/accesscontrol.php sets them for the pages. Set
  // them here so the API calls those same checks, never a copy.
  if ( $user !== null ) {
    $GLOBALS['uid'] = (int) $user['id'];
    $GLOBALS['level'] = $user['level'];
  }
  return $user;
}
