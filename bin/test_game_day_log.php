<?php
// test_game_day_log.php: Game_day_log, when each phase of a game began
// (sql/migrations/2026-12-game-day-log.sql), run against the real data in the dev VM:
//   docker compose exec -T web php /opt/werewolf/test_game_day_log.php
//
// It borrows a Finished game with the vote tally on and replays the dawns and dusks
// in its thread through the real scripts: scan_posts_for_votes.pl finds them and
// insert_votes_db.pl moves the game's clock and writes the log. It feeds in only
// dawn and dusk lines, so no votes, kills or orders are touched. Then it sets a
// phase by hand (game_day_log_manual, as the game page does).
//
// The game it borrows has no log rows of its own, no chat reset at dawn and no
// order locks (a dawn would clear them), so the Games trigger changes nothing else.
// cleanup() deletes the game's log rows and puts its phase, day and tally flag back,
// even after a failure. init_votes.sh isn't run: it deletes the game's posts.

include_once __DIR__ . '/api_test_lib.php';
include_once "$root/php/game_day_log.php";

echo "Game_day_log\n";

if ( ! one("show columns from Game_day_log like 'article_id'") ) {
  exit("Run sql/migrations/2026-12-game-day-log.sql first.\n");
}

// --- A Finished game to borrow ---------------------------------------------------------
$game = one("select g.id, g.title, g.phase, g.day, g.updated_tally from Games g
              where g.status = 'Finished' and g.auto_vt <> 'No' and g.dawn_chat_reset <> 'Yes' and g.day >= 2
                and exists(select 1 from Posts p where p.game_id = g.id)
                and not exists(select 1 from Game_day_log l where l.game_id = g.id)
                and not exists(select 1 from Players p where p.game_id = g.id and p.ga_lock is not null)
              order by g.end_date desc limit 1");
if ( ! $game ) {
  exit("No Finished game with the vote tally on, at least two days, and no chat reset or order locks.\n");
}
$gid = (int) $game['id'];
echo "Game $gid, {$game['title']} (ended {$game['phase']} {$game['day']})\n\n";

function cleanup(): void {
  global $gid, $game;
  db_query('delete from Game_day_log where game_id = ?', [$gid]);
  db_query('update Games set phase = ?, day = ?, updated_tally = ? where id = ?',
    [$game['phase'], (int) $game['day'], $game['updated_tally'], $gid]);
}
register_shutdown_function('cleanup');

function log_rows(int $gid): array {
  return rows('select phase, day, change_time, article_id from Game_day_log where game_id = ? order by id', [$gid]);
}

/** Replays $lines through insert_votes_db.pl from Night 0, as after init_votes.sh. */
function replay(int $gid, string $lines): void {
  db_query("update Games set phase = 'night', day = 0 where id = ?", [$gid]);
  $proc = proc_open(['perl', __DIR__ . '/insert_votes_db.pl', (string) $gid], [0 => ['pipe', 'r'], 2 => ['pipe', 'w']], $pipes);
  fwrite($pipes[0], $lines);
  fclose($pipes[0]);
  $err = stream_get_contents($pipes[2]);
  $code = proc_close($proc);
  if ( $code !== 0 || $err !== '' ) {
    exit("insert_votes_db.pl failed ($code): $err\n");
  }
}

// --- The thread's dawns and dusks, as the collector sees them ---------------------------
$scan = shell_exec('perl ' . escapeshellarg(__DIR__ . '/scan_posts_for_votes.pl') . " $gid 0 "
  . escapeshellarg(__DIR__ . '/short.txt') . ' 2>/dev/null') ?? '';
$lines = '';
$expected = [];  // "phase day" => article id, the first post that started it
[$phase, $day] = ['night', 0];
foreach ( explode("\n", $scan) as $line ) {
  $f = explode(',', $line);
  $type = $f[3] ?? '';
  if ( $type !== 'dawn' && $type !== 'dusk' ) {
    continue;
  }
  $lines .= "$line\n";
  if ( $type === 'dawn' && $phase === 'night' ) {
    [$phase, $day] = ['day', $day + 1];
  } elseif ( $type === 'dusk' ) {
    $phase = 'night';
  } else {
    continue;  // a second dawn by day changes nothing
  }
  $expected["$phase $day"] ??= (int) $f[0];
}
check('the thread has dawns and dusks', count($expected) >= 3, count($expected) . ' phases');

// --- Collector -----------------------------------------------------------------------------
replay($gid, $lines);
$log = log_rows($gid);
$after = one('select phase, day from Games where id = ?', [$gid]);
check('one row per phase, in order', array_map(fn($r) => "{$r['phase']} {$r['day']}", $log) === array_keys($expected),
  implode(', ', array_map(fn($r) => "{$r['phase']} {$r['day']}", $log)));
$last = end($log);
check('the last row is the phase the game ends in', $last && "{$last['phase']} {$last['day']}" === "{$after['phase']} {$after['day']}",
  "log: {$last['phase']} {$last['day']}, game: {$after['phase']} {$after['day']}");
$times_ok = true;
foreach ( $log as $r ) {
  $want = $expected["{$r['phase']} {$r['day']}"] ?? null;
  $post = one('select time_stamp from Posts where article_id = ?', [$want]);
  if ( (int) $r['article_id'] !== $want || ! $post || $r['change_time'] !== $post['time_stamp'] ) {
    $times_ok = false;
    echo "    {$r['phase']} {$r['day']}: article {$r['article_id']} at {$r['change_time']}, expected $want at " . ($post['time_stamp'] ?? '?') . "\n";
  }
}
check('each row has the post that started it, at its time', $times_ok);
if ( (string) $game['phase'] !== $after['phase'] || (int) $game['day'] !== (int) $after['day'] ) {
  echo "  note: the game had ended {$game['phase']} {$game['day']} (a phase was set by hand)\n";
}

replay($gid, $lines);
check('a replay adds nothing and keeps the first times', log_rows($gid) === $log);

// --- By hand, as the game page does ----------------------------------------------------------
$now = one('select phase, day from Games where id = ?', [$gid]);
$count = count(log_rows($gid));
game_day_log_manual($gid, $now['phase'], (int) $now['day']);
check('an unchanged phase logs nothing', count(log_rows($gid)) === $count);
game_day_log_manual($gid, 'dusk', 99);
check('an unknown phase logs nothing', count(log_rows($gid)) === $count);

$next = (int) $now['day'] + 1;
game_day_log_manual($gid, 'day', $next);
$row = one("select change_time, article_id, timestampdiff(second, change_time, now()) as age
              from Game_day_log where game_id = ? and phase = 'day' and day = ?", [$gid, $next]);
check('a new phase is logged at the time of the edit, with no post',
  $row && $row['article_id'] === null && (int) $row['age'] >= 0 && (int) $row['age'] < 60,
  $row ? "{$row['change_time']}, {$row['age']} s ago" : 'no row');

$before = log_rows($gid);
game_day_log_manual($gid, $log[0]['phase'], (int) $log[0]['day']);
check('setting an earlier phase again keeps its first time', log_rows($gid) === $before,
  "{$log[0]['phase']} {$log[0]['day']}");

cleanup();
$restored = one('select phase, day, updated_tally from Games where id = ?', [$gid]);
check('the game and its log are put back',
  ! log_rows($gid) && $restored == ['phase' => $game['phase'], 'day' => $game['day'], 'updated_tally' => $game['updated_tally']]);

finish();
