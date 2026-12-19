<?php
// stale_games.php: warn the moderators of stale games, then cancel the games
// nobody fixes (issue #91).
//
// What counts as stale lives in werewolf/php/stale.php: a dated game whose start
// date passed, a starts-when-full game that has been full for a month without
// starting, or one that hasn't filled in a year. The front page and the mobile
// app hide the same games.
//
// Each run, in this order:
//   0. Fill in: a full starts-when-full game with no full_since (it filled up
//      before that column existed) gets the time Cassandra last edited her
//      sign-up post, which is when its last player joined. BGG gives that time.
//      If BGG doesn't answer, the game is tried again on the next run.
//   1. Forget: a warned game that isn't stale any more (new start date, it
//      started, was canceled or lost a player) loses its warning. If it goes
//      stale again, it gets a fresh warning and a fresh GRACE_DAYS.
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
// A dry run still reads BGG in step 0, but keeps those times in memory only.
// With --apply it does nothing if it ran in the last MIN_HOURS_BETWEEN_RUNS
// hours. The scripts loop (docker-compose.prod.yml) checks LAST_RUN_FILE's age
// itself and starts PHP only when a run is due, so this runs once a day.

if ( PHP_SAPI !== 'cli' ) {
  exit("Run this from the command line.\n");
}

require_once '/var/www/html/php/db.php';
require_once '/var/www/html/php/game_cancel.php';
require_once '/var/www/html/php/stale.php';

const GRACE_DAYS = 14;
const MAIL_PAUSE_SECONDS = 20;
const BGG_READ_PAUSE_SECONDS = 2;
const SITE = 'https://cassandrawerewolf.com';
const LOCK_FILE = '/tmp/stale_games.lock';
// In the scripts-state volume (docker-compose.prod.yml), so a deploy doesn't reset it.
const LAST_RUN_FILE = '/var/lib/cassy-scripts/stale_games.last';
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
}

dbConnect();

// Mark the run only now that the database answered: dbConnect() stops the script when
// it can't connect (say, just after a restart, before the name "db" resolves), and the
// scripts loop then tries again a minute later instead of skipping a whole day.
if ( $apply ) {
  touch(LAST_RUN_FILE);
}

$stale = stale_sql('g');
$reason = stale_reason_sql('g');
// What steps 2 and 3 need to know about a game, for the log and the geekmails.
$fields = "g.id, g.title, g.thread_id, g.start_date, g.full_since, ($reason) as reason";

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

function games(string $sql, array $params = []): array {
  $result = db_query($sql, $params);
  return $result ? mysqli_fetch_all($result, MYSQLI_ASSOC) : [];
}

function day(string $datetime): string {
  return date('F j, Y', strtotime($datetime));
}

/** Why the game is stale, in a few words, for a list in a geekmail. */
function why(array $game): string {
  return match ( $game['reason'] ) {
    'full' => 'full since ' . day($game['full_since']) . ', not started',
    'open' => 'open since ' . day($game['start_date']) . ', still not full',
    default => 'was to start ' . day($game['start_date']),
  };
}

/** "Title" (why) and its link, for a list in a geekmail. */
function game_lines(array $games): string {
  $out = '';
  foreach ( $games as $game ) {
    $out .= '- "' . $game['title'] . '" (' . why($game) . ")\n"
          . '  ' . SITE . '/game/' . $game['thread_id'] . "\n";
  }
  return $out;
}

/** What a moderator can do about each kind of stale game among $games. */
function advice(array $games): string {
  $reasons = array_unique(array_column($games, 'reason'));
  $tips = [
    'date' => "A start date that has passed: if the game is still going ahead, set a new start date on its game page.",
    'full' => "A full game: start it.",
    'open' => "A game that hasn't filled up in a year: if you still want to run it, set a new start date on its game page. "
            . "It can stay \"starts when full\"; the new date gives it another year.",
  ];
  $out = '';
  foreach ( $tips as $kind => $tip ) {
    if ( in_array($kind, $reasons, true) ) {
      $out .= ( count($reasons) > 1 ? '- ' : '' ) . $tip . "\n";
    }
  }
  return $out;
}

function warning_mail(array $games, string $deadline): array {
  $one = count($games) === 1;
  return [
    $one ? "Your game \"{$games[0]['title']}\" will be canceled on $deadline"
         : count($games) . " of your games will be canceled on $deadline",
    ( $one ? "Cassandra's sign-up list now hides this game of yours as stale:"
           : "Cassandra's sign-up list now hides these games of yours as stale:" ) . "\n\n"
    . game_lines($games) . "\n"
    . "Players can still find " . ( $one ? "it" : "them" ) . " and join.\n\n"
    . advice($games) . "\n"
    . ( $one ? "If it isn't going ahead, you can cancel it now on its game page"
             : "If a game isn't going ahead, you can cancel it now on its game page" )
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
    . ( $one ? "It was stale" : "They were stale" )
    . ", and nothing changed in the " . GRACE_DAYS . " days after her notice. "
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

// 0. Fill in full_since from BGG for games that filled up before it existed.
// A dry run keeps the times here instead, so step 3 can show what it would do.
$found_full_since = []; // game id => full_since (dry run only)
$read = 0;
foreach ( games("select g.id, g.title, g.player_list_id from Games g
                  where g.status = 'Sign-up' and g.swf = 'Yes' and g.automod_id is null
                    and g.full_since is null and " . stale_full_sql('g')) as $game ) {
  $edited = null;
  if ( $game['player_list_id'] ) {
    if ( $read++ > 0 ) {
      sleep(BGG_READ_PAUSE_SECONDS);
    }
    $iso = BGG::get_article_edit_date((int) $game['player_list_id']);
    if ( $iso !== null && strtotime($iso) !== false ) {
      $edited = date('Y-m-d H:i:s', strtotime($iso)); // BGG gives UTC; the database keeps BGG time
    }
  }
  if ( $edited === null ) {
    say("full, but BGG gave no edit time for Cassandra's sign-up post; will try again: game {$game['id']} \"{$game['title']}\"");
    continue;
  }
  say("full since $edited (from BGG): game {$game['id']} \"{$game['title']}\"");
  if ( $apply ) {
    db_query("update Games set full_since = ? where id = ? and full_since is null", [$edited, (int) $game['id']]);
  } else {
    $found_full_since[(int) $game['id']] = $edited;
  }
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
foreach ( games("select $fields from Games g
                  where $stale and g.stale_notice_at <= now() - interval " . GRACE_DAYS . " day
                  order by g.start_date desc") as $game ) {
  if ( $apply ) {
    if ( ! game_cancel((int) $game['id']) ) {
      continue; // it started or was canceled meanwhile
    }
    sleep(MAIL_PAUSE_SECONDS); // game_cancel() edited a BGG post
  }
  $canceled[] = $game;
  say(( $apply ? 'canceled' : 'would cancel' ) . " ({$game['reason']}): game {$game['id']} \"{$game['title']}\"");
}

// 3. Warn about newly stale games.
$deadline = date('l, F j', strtotime('+' . GRACE_DAYS . ' days'));
$warned = games("select $fields from Games g
                  where $stale and g.stale_notice_at is null
                  order by g.start_date desc");
// Dry run: the games step 0 would have filled in, as if it had.
foreach ( $found_full_since as $id => $since ) {
  if ( (int) ( new DateTime('today') )->diff(new DateTime(date('Y-m-d', strtotime($since))))->days > FULL_STALE_DAYS ) {
    foreach ( games("select $fields from Games g where g.id = ? and g.stale_notice_at is null", [$id]) as $game ) {
      $warned[] = ['full_since' => $since, 'reason' => 'full'] + $game;
    }
  }
}
foreach ( $warned as $game ) {
  if ( $apply ) {
    db_query("update Games set stale_notice_at = now() where id = ?", [(int) $game['id']]);
  }
  say(( $apply ? 'warned' : 'would warn' ) . " ({$game['reason']}): game {$game['id']} \"{$game['title']}\"");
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
