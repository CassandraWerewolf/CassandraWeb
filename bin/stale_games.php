<?php
// stale_games.php: warn the moderators of stale games, then cancel the games
// nobody fixes (issue #91).
//
// A game is stale when it is in Sign-up, has a start date (not "starts when
// full"), isn't an automod game, and its start date is more than
// STALE_AFTER_DAYS days past. The front page hides exactly these games
// (werewolf/src/Games/Games.php); keep the two rules the same.
//
// Each run, in this order:
//   1. Forget: a warned game that isn't stale any more (new start date, or it
//      started or was canceled) loses its warning. If it goes stale again, it
//      gets a fresh warning and a fresh GRACE_DAYS.
//   2. Cancel: a game still stale GRACE_DAYS after its warning is canceled
//      (game_cancel(): status, and Cassandra's sign-up post says so).
//   3. Warn: a stale game with no warning is marked as warned today.
// Then each moderator gets one geekmail listing their games from steps 2 and 3,
// MAIL_PAUSE_SECONDS apart so BGG isn't flooded. One moderator may have many
// stale games; one message each keeps that from turning into spam.
//
// In the scripts container:
//     php /opt/werewolf/stale_games.php            dry run: shows what it would do
//     php /opt/werewolf/stale_games.php --apply    do it
// With --apply it does nothing if it ran in the last MIN_HOURS_BETWEEN_RUNS
// hours. The scripts loop (docker-compose.prod.yml) checks LAST_RUN_FILE's age
// itself and starts PHP only when a run is due, so this runs once a day.

if ( PHP_SAPI !== 'cli' ) {
  exit("Run this from the command line.\n");
}

require_once '/var/www/html/php/db.php';
require_once '/var/www/html/php/game_cancel.php';

const STALE_AFTER_DAYS = 3;
const GRACE_DAYS = 14;
const MAIL_PAUSE_SECONDS = 20;
const SITE = 'https://cassandrawerewolf.com';
const LOCK_FILE = '/tmp/stale_games.lock';
const LAST_RUN_FILE = '/tmp/stale_games.last';
const MIN_HOURS_BETWEEN_RUNS = 23;

date_default_timezone_set(getenv('TZ') ?: 'America/Chicago');
$apply = in_array('--apply', $argv, true);

function say(string $line): void {
  echo '[stale_games ' . date('c') . '] ' . $line . "\n";
}

if ( $apply ) {
  // One run at a time, at most once every MIN_HOURS_BETWEEN_RUNS hours.
  $lock = fopen(LOCK_FILE, 'c');
  if ( $lock === false || ! flock($lock, LOCK_EX | LOCK_NB) ) {
    exit(0);
  }
  clearstatcache();
  if ( file_exists(LAST_RUN_FILE) && filemtime(LAST_RUN_FILE) > time() - MIN_HOURS_BETWEEN_RUNS * 3600 ) {
    exit(0);
  }
  touch(LAST_RUN_FILE);
}

dbConnect();

// The stale rule, as SQL on Games g. coalesce: a missing start date is not stale.
$stale = "g.status = 'Sign-up' and g.swf = 'No' and g.automod_id is null
          and coalesce(datediff(now(), g.start_date) > " . STALE_AFTER_DAYS . ", 0)";

/** The game's moderators' BGG names, without Cassandra herself or blank names. */
function moderators(int $game_id): array {
  $result = db_query("select u.name from Moderators m join Users u on u.id = m.user_id
                       where m.game_id = ? and u.name <> 'Cassandra Project' and trim(u.name) <> ''
                       order by u.name", [$game_id]);
  $names = [];
  while ( $result && ( $row = mysqli_fetch_assoc($result) ) ) {
    $names[] = $row['name'];
  }
  return $names;
}

function games(string $sql): array {
  $result = db_query($sql);
  return $result ? mysqli_fetch_all($result, MYSQLI_ASSOC) : [];
}

/** "Title" (was to start Month d, yyyy) and its link, for a list in a geekmail. */
function game_lines(array $games): string {
  $out = '';
  foreach ( $games as $game ) {
    $out .= '- "' . $game['title'] . '" (was to start ' . date('F j, Y', strtotime($game['start_date'])) . ")\n"
          . '  ' . SITE . '/game/' . $game['thread_id'] . "\n";
  }
  return $out;
}

function warning_mail(array $games, string $deadline): array {
  $one = count($games) === 1;
  return [
    $one ? "Your game \"{$games[0]['title']}\" will be canceled on $deadline"
         : count($games) . " of your games will be canceled on $deadline",
    ( $one ? "The start date of your game has passed:" : "The start dates of these games of yours have passed:" ) . "\n\n"
    . game_lines($games) . "\n"
    . ( $one ? "It no longer shows" : "They no longer show" ) . " on Cassandra's sign-up list, but players can still find "
    . ( $one ? "it" : "them" ) . " and join.\n\n"
    . ( $one ? "If the game is still going ahead, set a new start date on its game page. "
                 . "If it isn't, you can cancel it there now"
             : "If a game is still going ahead, set a new start date on its game page. "
                 . "If it isn't, you can cancel it there now" )
    . ": Moderator Controls, \"Cancel this game\".\n\n"
    . "Otherwise Cassandra will cancel " . ( $one ? "it" : "them" ) . " on $deadline.\n",
  ];
}

function canceled_mail(array $games): array {
  $one = count($games) === 1;
  return [
    $one ? "Your game \"{$games[0]['title']}\" has been canceled" : count($games) . " of your games have been canceled",
    "Cassandra has canceled " . ( $one ? "this game" : "these games" ) . " of yours:\n\n"
    . game_lines($games) . "\n"
    . "The start date had passed, and nothing changed in the " . GRACE_DAYS . " days after her notice. "
    . ( $one ? "Her sign-up post in the game thread now says the game is canceled"
             : "Her sign-up post in each game thread now says the game is canceled" )
    . ", and nobody can join.\n",
  ];
}

/** Each moderator's games: [name => [game, ...]]. */
function by_moderator(array $games): array {
  $out = [];
  foreach ( $games as $game ) {
    foreach ( moderators((int) $game['id']) as $name ) {
      $out[$name][] = $game;
    }
  }
  ksort($out, SORT_NATURAL | SORT_FLAG_CASE);
  return $out;
}

$bgg = null;
$sent = 0;
function send(string $to, array $mail): void {
  global $apply, $bgg, $sent;
  if ( ! $apply ) {
    return;
  }
  if ( $sent > 0 ) {
    sleep(MAIL_PAUSE_SECONDS);
  }
  $bgg ??= BGG::authAsCassy();
  $bgg->send_geekmail($to, $mail[0], $mail[1], true); // copy kept in Cassandra's Sent folder
  $sent++;
}

function show(string $to, array $mail): void {
  echo "\n----- To: $to -----\nSubject: $mail[0]\n\n$mail[1]";
}

// 1. Forget warnings on games that aren't stale any more.
foreach ( games("select g.id, g.title from Games g where g.stale_notice_at is not null and not ($stale)") as $game ) {
  say("no longer stale, warning cleared: game {$game['id']} \"{$game['title']}\"");
  if ( $apply ) {
    db_query("update Games set stale_notice_at = null where id = ?", [(int) $game['id']]);
  }
}

// 2. Cancel games still stale GRACE_DAYS after their warning.
$canceled = [];
foreach ( games("select g.id, g.title, g.thread_id, g.start_date from Games g
                  where $stale and g.stale_notice_at <= now() - interval " . GRACE_DAYS . " day
                  order by g.start_date desc") as $game ) {
  if ( $apply ) {
    if ( ! game_cancel((int) $game['id']) ) {
      continue; // it started or was canceled meanwhile
    }
    sleep(MAIL_PAUSE_SECONDS); // game_cancel() edited a BGG post
  }
  $canceled[] = $game;
  say(( $apply ? 'canceled' : 'would cancel' ) . ": game {$game['id']} \"{$game['title']}\"");
}

// 3. Warn about newly stale games.
$deadline = date('l, F j', strtotime('+' . GRACE_DAYS . ' days'));
$warned = games("select g.id, g.title, g.thread_id, g.start_date from Games g
                  where $stale and g.stale_notice_at is null
                  order by g.start_date desc");
foreach ( $warned as $game ) {
  if ( $apply ) {
    db_query("update Games set stale_notice_at = now() where id = ?", [(int) $game['id']]);
  }
  say(( $apply ? 'warned' : 'would warn' ) . ": game {$game['id']} \"{$game['title']}\"");
}

// One geekmail per moderator for each kind of news.
$mails = 0;
foreach ( [['canceled', $canceled], ['warning', $warned]] as [$kind, $games] ) {
  foreach ( by_moderator($games) as $name => $theirs ) {
    $mail = $kind === 'canceled' ? canceled_mail($theirs) : warning_mail($theirs, $deadline);
    if ( ! $apply ) {
      show($name, $mail);
    }
    send($name, $mail);
    $mails++;
    say(( $apply ? 'mailed' : 'would mail' ) . " $name: $kind, " . count($theirs) . " game(s)");
  }
}

say(count($canceled) . " canceled, " . count($warned) . " warned, $mails geekmails"
    . ( $apply ? '.' : '. Dry run: nothing was changed or sent.' ));
