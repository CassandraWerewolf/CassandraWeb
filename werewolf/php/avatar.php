<?php
// avatar.php: players' BGG avatars, kept on our own server.
//
// BGG asks sites not to hotlink its images, so each avatar is fetched once and kept as
// a small WebP file in AVATAR_DIR, outside the web root. Apache serves that folder at
// /avatars/ (php/avatars.conf). Bio.avatar holds only the file name.
//
// File names are "<user id>-<BGG avatar id>.webp". BGG gives every uploaded avatar a new
// id (avatar_id135556.png), so the daily refresh can see that nothing changed by
// comparing names, without downloading the picture again. A new picture gets a new name,
// and so a new URL, which lets browsers keep each file forever.
//
// Who calls this:
//   - the profile page's "Refresh from BGG" button (players/edit_profile.php);
//   - the daily job bin/avatars.php (scripts container), which refreshes active players
//     and removes files no Bio row names any more (avatar_sweep()).
//
// Every BGG request sends the User-Agent BGG's Cloudflare rule allows, and the XML API
// needs the BGG_API_TOKEN (both containers get it).

include_once __DIR__ . '/db.php';

const AVATAR_DIR = '/var/lib/cassy-avatars';
const AVATAR_URL = '/avatars/';
/** Our file names. Anything else in Bio.avatar (old "Name.jpg" values) is not shown. */
const AVATAR_NAME_PATTERN = '/^[0-9]+-[0-9]+\.webp$/';
const AVATAR_SIZE = 128;            // px, square; smaller originals are not enlarged
const AVATAR_MAX_BYTES = 2000000;   // BGG avatars are a few KB; refuse anything huge
const AVATAR_USER_AGENT = 'CassandraWerewolf/1.0 https://cassandrawerewolf.com';
const AVATAR_TIMEOUT_SECONDS = 15;
/** The sweep leaves files younger than this alone: one may be about to be saved. */
const AVATAR_SWEEP_MIN_AGE_SECONDS = 3600;

/** The URL for a Bio.avatar value, or null when there is no (valid) avatar. */
function avatar_url(?string $file): ?string {
  return ( $file !== null && preg_match(AVATAR_NAME_PATTERN, $file) ) ? AVATAR_URL . $file : null;
}

/** GET a URL from BGG. Returns the body, or null on any failure; $status gets the HTTP status (0 if none). */
function avatar_http_get(string $url, array $headers = [], ?int &$status = null): ?string {
  $ch = curl_init($url);
  $body = '';
  curl_setopt_array($ch, [
    CURLOPT_USERAGENT => AVATAR_USER_AGENT,
    CURLOPT_HTTPHEADER => $headers,
    CURLOPT_TIMEOUT => AVATAR_TIMEOUT_SECONDS,
    CURLOPT_CONNECTTIMEOUT => AVATAR_TIMEOUT_SECONDS,
    CURLOPT_PROTOCOLS => CURLPROTO_HTTPS,
    CURLOPT_FOLLOWLOCATION => false,
    // Stop reading as soon as the body is too big.
    CURLOPT_WRITEFUNCTION => function ($ch, string $chunk) use (&$body): int {
      $body .= $chunk;
      return strlen($body) > AVATAR_MAX_BYTES ? 0 : strlen($chunk);
    },
  ]);
  $ok = curl_exec($ch);
  $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
  return ( $ok && $status === 200 ) ? $body : null;
}

/**
 * The avatar link BGG has for this user: a URL, '' when they have none ("N/A"),
 * false when BGG has no such user (the account was deleted: every name in Users
 * came from a BGG account), or null when BGG couldn't be asked (down, rate limit,
 * no token).
 */
function avatar_bgg_link(string $bgg_name): string|false|null {
  $token = getenv('BGG_API_TOKEN');
  if ( ! $token ) {
    return null;
  }
  $status = 0;
  $xml = avatar_http_get('https://boardgamegeek.com/xmlapi2/user?name=' . rawurlencode($bgg_name),
                         ['Authorization: Bearer ' . $token], $status);
  if ( $xml === null ) {
    // BGG answers an unknown name with 404 (checked 2026-12-17); anything else is a failure.
    return $status === 404 ? false : null;
  }
  $user = @simplexml_load_string($xml, 'SimpleXMLElement', LIBXML_NONET);
  if ( $user === false ) {
    return null;
  }
  // Older API behavior: an unknown name answered 200 with an empty id.
  if ( (string) $user['id'] === '' ) {
    return false;
  }
  $link = trim((string) $user->avatarlink['value']);
  return ( $link === '' || $link === 'N/A' ) ? '' : $link;
}

/** Only pictures on BGG's image servers are downloaded, never any other address. */
function avatar_link_allowed(string $link): bool {
  $parts = parse_url($link);
  return ( $parts['scheme'] ?? '' ) === 'https'
      && (bool) preg_match('/(^|\.)geekdo-static\.com$/', strtolower($parts['host'] ?? ''));
}

/** BGG's id for this picture (avatar_id135556.png → 135556); a checksum if it has none. */
function avatar_bgg_id(string $link): string {
  return preg_match('/avatar_id([0-9]+)\./', $link, $m) ? $m[1] : sprintf('%u', crc32($link));
}

/** Turn a downloaded picture into a square WebP file. Returns false if it isn't a picture. */
function avatar_save_webp(string $image_bytes, string $path): bool {
  $src = @imagecreatefromstring($image_bytes);
  if ( $src === false ) {
    return false;
  }
  $w = imagesx($src);
  $h = imagesy($src);
  // The centre square, scaled down to AVATAR_SIZE (never up).
  $side = min($w, $h);
  $size = min(AVATAR_SIZE, $side);
  $dst = imagecreatetruecolor($size, $size);
  imagealphablending($dst, false);
  imagesavealpha($dst, true);
  imagefill($dst, 0, 0, imagecolorallocatealpha($dst, 0, 0, 0, 127));
  imagecopyresampled($dst, $src, 0, 0, intdiv($w - $side, 2), intdiv($h - $side, 2), $size, $size, $side, $side);
  // Write to a temporary name first, then rename: a half-written file is never served.
  $tmp = $path . '.tmp';
  $ok = imagewebp($dst, $tmp, 85) && rename($tmp, $path);
  if ( ! $ok ) {
    @unlink($tmp);
  }
  return $ok;
}

/** Delete one of our avatar files. Anything not named like ours is left alone. */
function avatar_delete_file(?string $file): void {
  if ( $file !== null && preg_match(AVATAR_NAME_PATTERN, $file) ) {
    @unlink(AVATAR_DIR . '/' . $file);
  }
}

/** The user's Bio.avatar now, or null. */
function avatar_current(int $user_id): ?string {
  $result = db_query('select avatar from Bio where user_id = ?', [$user_id]);
  $row = $result ? mysqli_fetch_assoc($result) : null;
  return $row['avatar'] ?? null;
}

/** Store the file name (or null). Most users have no Bio row yet, so make one if needed. */
function avatar_store(int $user_id, ?string $file): bool {
  return (bool) db_query('insert into Bio (user_id, avatar) values (?, ?)
                          on duplicate key update avatar = values(avatar)', [$user_id, $file]);
}

/**
 * Bring the user's avatar in line with BGG. Returns one of:
 *   'updated'   a new picture was saved (the old file is deleted)
 *   'unchanged' BGG has the same picture we already keep
 *   'none'      the user has no avatar on BGG (any old one is removed)
 *   'deleted'   BGG has no such user any more: Users.bgg_deleted_at is set (the first
 *               time) and the last avatar we have is kept; the daily job skips them
 *   'error'     BGG couldn't be asked, or the picture couldn't be read; nothing changed
 */
function avatar_refresh(int $user_id, string $bgg_name): string {
  $link = avatar_bgg_link($bgg_name);
  if ( $link === null ) {
    return 'error';
  }
  if ( $link === false ) {
    db_query('update Users set bgg_deleted_at = now() where id = ? and bgg_deleted_at is null', [$user_id]);
    return 'deleted';
  }
  // BGG knows the name (again): a player who re-created their account and pressed
  // "Refresh from BGG" is no longer marked as deleted.
  db_query('update Users set bgg_deleted_at = null where id = ? and bgg_deleted_at is not null', [$user_id]);
  $old = avatar_current($user_id);

  if ( $link === '' ) {
    if ( $old === null ) {
      return 'none';
    }
    if ( ! avatar_store($user_id, null) ) {
      return 'error';
    }
    avatar_delete_file($old);
    return 'none';
  }

  if ( ! avatar_link_allowed($link) ) {
    return 'error';
  }
  $file = $user_id . '-' . avatar_bgg_id($link) . '.webp';
  if ( $file === $old && is_file(AVATAR_DIR . '/' . $file) ) {
    return 'unchanged';
  }

  // Order matters: the new file exists before Bio names it, and the old file goes only
  // after nothing names it. If the delete fails, the daily sweep removes it later.
  $bytes = avatar_http_get($link);
  if ( $bytes === null || ! avatar_save_webp($bytes, AVATAR_DIR . '/' . $file) ) {
    return 'error';
  }
  if ( ! avatar_store($user_id, $file) ) {
    return 'error'; // the new file is left for the sweep
  }
  if ( $old !== $file ) {
    avatar_delete_file($old);
  }
  return 'updated';
}

/**
 * Tidy up: delete files that no Bio row names (replaced pictures whose delete failed,
 * users removed), and clear Bio values that aren't our files (the old "Name.jpg"
 * avatars, whose files are long gone). Returns what it did, for the job's log.
 * With $apply false it only counts.
 */
function avatar_sweep(bool $apply): array {
  $done = ['files_deleted' => 0, 'old_values_cleared' => 0];

  $result = db_query("select count(*) from Bio where avatar is not null and avatar not regexp '^[0-9]+-[0-9]+\\\\.webp$'");
  $done['old_values_cleared'] = $result ? (int) mysqli_fetch_row($result)[0] : 0;
  if ( $apply && $done['old_values_cleared'] > 0 ) {
    db_query("update Bio set avatar = null where avatar is not null and avatar not regexp '^[0-9]+-[0-9]+\\\\.webp$'");
  }

  $named = [];
  $result = db_query('select avatar from Bio where avatar is not null');
  while ( $result && ( $row = mysqli_fetch_row($result) ) ) {
    $named[$row[0]] = true;
  }
  foreach ( scandir(AVATAR_DIR) ?: [] as $entry ) {
    $path = AVATAR_DIR . '/' . $entry;
    if ( ! is_file($path) || isset($named[$entry]) ) {
      continue;
    }
    // Our files and leftover .tmp files only, and only once they're old enough.
    $ours = preg_match(AVATAR_NAME_PATTERN, $entry) || preg_match('/^[0-9]+-[0-9]+\.webp\.tmp$/', $entry);
    if ( $ours && filemtime($path) < time() - AVATAR_SWEEP_MIN_AGE_SECONDS ) {
      $done['files_deleted']++;
      if ( $apply ) {
        @unlink($path);
      }
    }
  }
  return $done;
}
