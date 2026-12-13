<?php
// csrf.php: stops other websites from submitting Cassy forms as the logged-in user.
//
// The login cookie is SameSite=Lax, so browsers already leave it off other sites'
// POSTs. This is the second line of defence, checked centrally by accesscontrol.php
// for every logged-in POST:
//   1. The browser's own labels (Sec-Fetch-Site, Origin) must not say the request
//      came from another site.
//   2. The request must prove it came from a Cassy page, by either
//      - a form field "csrf" holding csrf_token() (add csrf_field() to every POST form), or
//      - the header "X-Cassy-Request: 1", sent by Cassy's own JavaScript. Another site
//        can't add a custom header without CORS permission, which Cassy never gives.
//
// The token needs no session and no server key: it is an HMAC of the secret half of
// this browser's login cookie, which other sites can't read. It changes whenever the
// login does (logging in again, changing the password), so a form left open across
// that is refused with "reload the page and try again".

include_once __DIR__ . '/auth.php';

const CSRF_FIELD = 'csrf';
const CSRF_HEADER = 'HTTP_X_CASSY_REQUEST';

/** This browser's CSRF token, or '' when not logged in. */
function csrf_token(): string {
  $secret = auth_browser_secret();
  return $secret === null ? '' : hash_hmac('sha256', 'cassy-csrf-v1', $secret);
}

/** The hidden form field carrying the token. Put it inside every POST form. */
function csrf_field(): string {
  $token = csrf_token();
  return $token === '' ? '' : "<input type='hidden' name='" . CSRF_FIELD . "' value='" . $token . "' />";
}

/** True when the browser says this request came from another site. */
function csrf_is_cross_site(): bool {
  $site = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? null;
  if ( is_string($site) ) {
    // same-origin: from a Cassy page; none: typed, bookmarked or reloaded by the user.
    return ! in_array($site, ['same-origin', 'none'], true);
  }
  $origin = $_SERVER['HTTP_ORIGIN'] ?? null;
  if ( is_string($origin) ) {
    $scheme = ( ! empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off' ) ? 'https' : 'http';
    return ! hash_equals($scheme . '://' . ($_SERVER['HTTP_HOST'] ?? ''), $origin);
  }
  return false; // an old browser or a script: the token check below still applies
}

/** True when the request carries a valid token or Cassy's JavaScript header. */
function csrf_has_proof(): bool {
  if ( ($_SERVER[CSRF_HEADER] ?? '') === '1' ) {
    return true;
  }
  $token = csrf_token();
  $sent = $_POST[CSRF_FIELD] ?? null;
  return $token !== '' && is_string($sent) && hash_equals($token, $sent);
}

// --- Links and JavaScript requests that change data on GET ---------------------
// A plain link can't carry a form field, so such links carry the token in the URL
// (csrf_query()), and JavaScript that builds such URLs reads it from cassy_csrf
// (csrf_js()). JavaScript GET requests send the X-Cassy-Request header instead.
// The page then calls csrf_require() before it changes anything. Referrer-Policy:
// same-origin keeps the token out of other sites' logs.

/** "csrf=<token>" for a link that changes data; add it with ? or &. */
function csrf_query(): string {
  return CSRF_FIELD . '=' . csrf_token();
}

/** A script tag defining cassy_csrf, for JavaScript that builds such links. */
function csrf_js(): string {
  return "<script>var cassy_csrf = " . json_encode(csrf_token()) . ";</script>\n";
}

/**
 * For a page that changes data on GET: stop unless the request came from a Cassy
 * page (a token in the URL or form, or Cassy's JavaScript header) and the browser
 * doesn't label it as coming from another site. Call before any output.
 */
function csrf_require(): void {
  if ( csrf_is_cross_site() ) {
    csrf_refuse('cross-site request');
  }
  if ( ($_SERVER[CSRF_HEADER] ?? '') === '1' ) {
    return;
  }
  $token = csrf_token();
  $sent = $_GET[CSRF_FIELD] ?? $_POST[CSRF_FIELD] ?? null;
  if ( $token === '' || ! is_string($sent) || ! hash_equals($token, $sent) ) {
    csrf_refuse('missing or wrong token');
  }
}

/** Refuse the request with a 403 page. */
function csrf_refuse(string $why): never {
  error_log('CSRF: refused ' . ($_SERVER['REQUEST_METHOD'] ?? '') . ' ' . ($_SERVER['SCRIPT_NAME'] ?? '') . ': ' . $why);
  http_response_code(403);
  header('Content-Type: text/html; charset=utf-8');
?>
<html>
<head>
<title>This form expired</title>
</head>
<body>
<h1>This form expired</h1>
<p>For your safety this request was not carried out. Go back, reload the page and try again.</p>
<p>Return to <a href='/'>the main page</a>.</p>
</body>
</html>
<?php
  exit;
}
?>
