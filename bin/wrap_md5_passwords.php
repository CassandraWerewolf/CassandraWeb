<?php
// wrap_md5_passwords.php: protect every old MD5 password hash right away.
//
// Old accounts store an unsalted MD5 of the password, which is quick to crack
// from a copy of the database. This wraps each one in bcrypt:
//     md5bcrypt$ + password_hash(<the MD5>)
// auth.php accepts that format and replaces it with a plain password_hash()
// the next time the player logs in. Nobody's password changes.
//
// Run AFTER the PR A1 deploy (the old code can't read wrapped hashes), and after
// a backup of the Users table. In the web container:
//     php /opt/werewolf/wrap_md5_passwords.php            dry run: counts only
//     php /opt/werewolf/wrap_md5_passwords.php --apply    write the changes
//
// Safe to run again: it only touches hashes that are still plain MD5. It prints
// counts, never hashes.

if ( PHP_SAPI !== 'cli' ) {
  exit("Run this from the command line.\n");
}

require_once '/var/www/html/php/db.php';
require_once '/var/www/html/php/auth.php';

$apply = in_array('--apply', $argv, true);
dbConnect();

$counts = ['md5' => 0, 'wrapped' => 0, 'modern' => 0, 'none' => 0, 'other' => 0];
$todo = [];
$result = db_query("select id, password from Users");
if ( ! $result instanceof mysqli_result ) {
  fwrite(STDERR, "Could not read the Users table.\n");
  exit(1);
}
while ( $row = mysqli_fetch_assoc($result) ) {
  $hash = (string) $row['password'];
  if ( preg_match('/^[0-9a-f]{32}$/', $hash) ) {
    $counts['md5']++;
    $todo[(int) $row['id']] = $hash;
  } elseif ( str_starts_with($hash, AUTH_WRAPPED_PREFIX) ) {
    $counts['wrapped']++;
  } elseif ( str_starts_with($hash, '$') ) {
    $counts['modern']++;
  } elseif ( $hash === 'none' || $hash === '' ) {
    $counts['none']++;
  } else {
    $counts['other']++;
  }
}

echo "Users: " . array_sum($counts) . "\n";
echo "  plain MD5 (to wrap):        {$counts['md5']}\n";
echo "  already wrapped:            {$counts['wrapped']}\n";
echo "  modern (password_hash):     {$counts['modern']}\n";
echo "  no password set ('none'):   {$counts['none']}\n";
echo "  other (left alone):         {$counts['other']}\n";

if ( ! $apply ) {
  echo "\nDry run: nothing changed. Run again with --apply to wrap {$counts['md5']} hashes.\n";
  exit(0);
}

$done = 0;
$skipped = 0;
$start = microtime(true);
foreach ( $todo as $id => $md5 ) {
  $wrapped = AUTH_WRAPPED_PREFIX . password_hash($md5, PASSWORD_DEFAULT);
  // "and password = ?": if the player logged in meanwhile (and got a modern
  // hash), leave their new hash alone.
  db_query("update Users set password = ? where id = ? and password = ?", [$wrapped, $id, $md5]);
  if ( mysqli_affected_rows(__mysql_compat_link()) === 1 ) {
    $done++;
  } else {
    $skipped++;
  }
  if ( ($done + $skipped) % 250 === 0 ) {
    echo "  ... " . ($done + $skipped) . " of " . count($todo) . "\n";
  }
}
printf("\nWrapped %d hashes (%d changed meanwhile, left alone) in %.0f seconds.\n", $done, $skipped, microtime(true) - $start);
