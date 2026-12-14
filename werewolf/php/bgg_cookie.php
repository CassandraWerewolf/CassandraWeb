<?php
// bgg_cookie.php: "Remember BGG password", stored encrypted in the user's browser.
//
// The BGG password is never stored in the database. When "remember" is ticked it is
// kept in the __Host-cassy_bgg cookie, encrypted with the server's CASSY_COOKIE_KEY
// (XChaCha20-Poly1305). The encryption is tied to the Cassy user id, so the cookie
// only works for the Cassy user who saved it, and a copy of the cookie is useless
// without the key. Changing the key makes every saved BGG password stop working
// (users type theirs once more); nothing else breaks.
//
// Without a valid key, nothing is remembered: the typed password still works, and
// the password is never stored unencrypted.
//
// Used by php/bgg.php (the forms that post to BGG), php/accesscontrol.php (converts
// the old plaintext cookie) and php/auth.php (logout forgets it).

const BGG_COOKIE = '__Host-cassy_bgg';
const BGG_COOKIE_DAYS = 365;
const BGG_COOKIE_VERSION = 'v1';
// The old cookie, which held the BGG password in plain text (TODO remove after 2027-12-01).
const BGG_LEGACY_COOKIE = 'bgg_password';

/** The 32-byte key from CASSY_COOKIE_KEY (base64), or null if it is missing or invalid. */
function bgg_cookie_key(): ?string {
  static $key = false;
  if ( $key !== false ) {
    return $key;
  }
  $raw = getenv('CASSY_COOKIE_KEY');
  $decoded = is_string($raw) ? base64_decode(trim($raw), true) : false;
  if ( is_string($decoded) && strlen($decoded) === SODIUM_CRYPTO_AEAD_XCHACHA20POLY1305_IETF_KEYBYTES ) {
    return $key = $decoded;
  }
  error_log('CASSY_COOKIE_KEY is missing or not 32 bytes of base64: "Remember BGG password" is off.');
  return $key = null;
}

/** The associated data: binds a cookie to one Cassy user (and to this cookie format). */
function bgg_cookie_ad(int $uid): string {
  return 'cassy-bgg-' . BGG_COOKIE_VERSION . ':' . $uid;
}

/** Save $password for Cassy user $uid. Does nothing without a valid key. Call before output. */
function bgg_save_password(int $uid, string $password): void {
  $key = bgg_cookie_key();
  if ( $key === null || $password === '' || $uid <= 0 ) {
    return;
  }
  $nonce = random_bytes(SODIUM_CRYPTO_AEAD_XCHACHA20POLY1305_IETF_NPUBBYTES);
  $box = sodium_crypto_aead_xchacha20poly1305_ietf_encrypt($password, bgg_cookie_ad($uid), $nonce, $key);
  $value = BGG_COOKIE_VERSION . '.' . sodium_bin2base64($nonce . $box, SODIUM_BASE64_VARIANT_URLSAFE_NO_PADDING);
  bgg_set_cookie(BGG_COOKIE, $value, time() + 86400 * BGG_COOKIE_DAYS);
}

/**
 * The BGG password saved for Cassy user $uid, or null. A cookie that can't be
 * decrypted (another user's, tampered with, or saved under an old key) is deleted.
 * Call before output, because it may delete the cookie.
 */
function bgg_saved_password(int $uid): ?string {
  $raw = $_COOKIE[BGG_COOKIE] ?? null;
  if ( ! is_string($raw) || $raw === '' ) {
    return null;
  }
  $key = bgg_cookie_key();
  if ( $key === null ) {
    return null; // keep the cookie: it works again once the key is back
  }
  $password = bgg_decrypt($raw, $uid, $key);
  if ( $password === null ) {
    bgg_set_cookie(BGG_COOKIE, '', time() - 3600);
  }
  return $password;
}

/** Whether a saved BGG password for $uid can be used (for the "(saved)" hint). Never changes cookies. */
function bgg_has_saved_password(int $uid): bool {
  $raw = $_COOKIE[BGG_COOKIE] ?? null;
  $key = bgg_cookie_key();
  return is_string($raw) && $key !== null && bgg_decrypt($raw, $uid, $key) !== null;
}

/** Forget the saved BGG password, new and old cookie. Call before output. */
function bgg_forget_password(): void {
  if ( isset($_COOKIE[BGG_COOKIE]) ) {
    bgg_set_cookie(BGG_COOKIE, '', time() - 3600);
  }
  if ( isset($_COOKIE[BGG_LEGACY_COOKIE]) ) {
    setcookie(BGG_LEGACY_COOKIE, '', time() - 3600, '/', '', true, true);
  }
}

/**
 * The old cookie held the BGG password in plain text (TODO remove after 2027-12-01).
 * With a valid key, re-save it encrypted for $uid and delete the old one. Without a
 * key, leave it alone, so nobody loses a saved password. Call before output.
 */
function bgg_upgrade_legacy_cookie(int $uid): void {
  $old = $_COOKIE[BGG_LEGACY_COOKIE] ?? null;
  if ( ! is_string($old) || bgg_cookie_key() === null ) {
    return;
  }
  if ( $old !== '' && ! isset($_COOKIE[BGG_COOKIE]) ) {
    bgg_save_password($uid, $old);
  }
  setcookie(BGG_LEGACY_COOKIE, '', time() - 3600, '/', '', true, true);
}

function bgg_decrypt(string $raw, int $uid, string $key): ?string {
  $prefix = BGG_COOKIE_VERSION . '.';
  if ( $uid <= 0 || ! str_starts_with($raw, $prefix) ) {
    return null;
  }
  try {
    $bin = sodium_base642bin(substr($raw, strlen($prefix)), SODIUM_BASE64_VARIANT_URLSAFE_NO_PADDING);
  } catch ( SodiumException ) {
    return null;
  }
  $nlen = SODIUM_CRYPTO_AEAD_XCHACHA20POLY1305_IETF_NPUBBYTES;
  if ( strlen($bin) <= $nlen + SODIUM_CRYPTO_AEAD_XCHACHA20POLY1305_IETF_ABYTES ) {
    return null;
  }
  $password = sodium_crypto_aead_xchacha20poly1305_ietf_decrypt(substr($bin, $nlen), bgg_cookie_ad($uid), substr($bin, 0, $nlen), $key);
  return is_string($password) && $password !== '' ? $password : null;
}

function bgg_set_cookie(string $name, string $value, int $expires): void {
  setcookie($name, $value, [
    'expires'  => $expires,
    'path'     => '/',
    'secure'   => true,
    'httponly' => true,
    'samesite' => 'Lax',
  ]);
}
?>
