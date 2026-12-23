<?php
// Exports one player's stats pages (what werewolf/players/show_player_stats.php,
// show_user_games_played.php and show_user_games_modded.php show) as JSON, for the
// web/ player mockup. Run it in the dev VM's web container with the player's name:
//   ssh todd@172.16.69.50 'cd ~/cassy-test && docker compose exec -T web php -- xandryyte' \
//     < web/mock/export-player.php > web/public/mock/player-xandryyte.json
// web/public/mock/*.json is git-ignored: it is real data and stays on this Mac.
// Read-only: every statement is a SELECT. Role, role type and side of games still In
// Progress are left out here, as the API will leave them out for every viewer.
chdir('/var/www/html');
require_once 'setup.php';
require_once 'php/db.php';
dbConnect();

$name = (string) ($argv[1] ?? '');
if ( $name === '' ) {
  fwrite(STDERR, "Usage: php -- <player name>\n");
  exit(1);
}

function rows(string $sql, array $params = []): array {
  $result = db_query($sql, $params);
  $out = [];
  while ( $row = mysql_fetch_array($result, MYSQLI_ASSOC) ) { $out[] = $row; }
  return $out;
}
function one(string $sql, array $params = []) {
  $r = rows($sql, $params);
  return $r ? reset($r[0]) : null;
}

$uid = one("select id from Users where name=?", [$name]);
if ( $uid === null ) {
  fwrite(STDERR, "No player named $name\n");
  exit(1);
}
$uid = (int) $uid;

// The player's posts in every game, in one query.
$posts = [];
foreach ( rows("select game_id, count(*) n from Posts where user_id=? group by game_id", [$uid]) as $r ) {
  $posts[(int) $r['game_id']] = (int) $r['n'];
}
$postsIn = fn($gid) => $posts[(int) $gid] ?? 0;

// A game as the old get_game() shows it: number, title (linked by thread), complexity, moderators.
$gameCache = [];
function game($gid): array {
  global $gameCache;
  $gid = (int) $gid;
  if ( ! isset($gameCache[$gid]) ) {
    $g = rows("select id, number, title, thread_id, status, complex, swf, automod_id from Games where id=?", [$gid])[0];
    $g['mods'] = array_column(rows("select name from Users join Moderators on Users.id=Moderators.user_id where game_id=? order by name", [$gid]), 'name');
    $gameCache[$gid] = [
      'id' => $gid,
      'number' => $g['number'] === null || $g['number'] === '' ? null : (int) $g['number'],
      'title' => $g['title'],
      'thread_id' => $g['thread_id'],
      'status' => $g['status'],
      'complex' => $g['complex'] ?: null,
      'automod' => $g['automod_id'] !== null,
      'mods' => $g['mods'],
    ];
  }
  return $gameCache[$gid];
}

$played = rows("select games_played games, `rank` from Users_game_ranks where name=?", [$name])[0] ?? ['games' => 0, 'rank' => null];
$modded = rows("select games_moderated games, `rank` from Users_modded_ranks where name=?", [$name])[0] ?? ['games' => 0, 'rank' => null];

// played_with_counts() in php/common.php: everyone in the player's finished games.
$finished = array_map('intval', array_column(rows("select g.id from Players p join Games g on p.game_id=g.id where g.status='Finished' and p.user_id=?
  union select g.id from Replacements r join Games g on r.game_id=g.id where g.status='Finished' and r.replace_id=?", [$uid, $uid]), 'id'));
$with = $finished ? rows("select u.id, count(*) n from Players_all p join Users u on p.user_id=u.id
  where p.game_id in (" . implode(',', $finished) . ") group by u.id", []) : [];
$withIds = array_map('intval', array_column($with, 'id'));

$list = fn(array $ids, bool $withPosts) => array_map(fn($r) => ['game' => game($r['id'])] + ($withPosts ? ['posts' => $postsIn($r['id'])] : []) + (isset($r['start']) ? ['start' => $r['start']] : []), $ids);

$out = [
  'name' => $name,
  'played' => ['games' => (int) $played['games'], 'rank' => $played['rank'] === null ? null : (int) $played['rank']],
  'modded' => ['games' => (int) $modded['games'], 'rank' => $modded['rank'] === null ? null : (int) $modded['rank']],
  // The old page shows count($with), which includes the player; this keeps both.
  'played_with' => count($with),
  'played_with_includes_self' => in_array($uid, $withIds, true),
  'signed_up' => $list(rows("select Games.id, if(swf='Yes','When Full',date_format(start_date, '%b-%d-%y')) start,
      if((datediff(now(), start_date) <= 3 or automod_id is not null), 0, 1) old_games
    from Games join Players_all on Games.id=Players_all.game_id where Players_all.user_id=? and Games.status='Sign-up'
    order by old_games, swf, start_date", [$uid]), false),
  'future_modded' => $list(rows("select Games.id, if(swf='Yes','When Full',date_format(start_date, '%b-%d-%y')) start
    from Games join Moderators on Moderators.game_id=Games.id where Moderators.user_id=? and Games.status='Sign-up'
    order by swf, start_date", [$uid]), false),
  'playing' => $list(rows("select Games.id from Games join Players_r on Games.id=Players_r.game_id
    where Players_r.user_id=? and Games.status='In Progress' order by number", [$uid]), true),
  'last_played' => $list(rows("select g.id from Games g join Players_r p on p.game_id=g.id where p.user_id=?
    and (g.status='Finished' or (p.death_day != '' and p.death_day is not null) or (p.death_phase != '' and p.death_phase is not null))
    and number is not null order by end_date desc, number desc limit 5", [$uid]), true),
  'moderating' => $list(rows("select Games.id from Games join Moderators on Moderators.game_id=Games.id
    where Moderators.user_id=? and Games.status='In Progress' order by number", [$uid]), true),
  'last_modded' => $list(rows("select Games.id from Games join Moderators on Moderators.game_id=Games.id
    where Moderators.user_id=? and Games.status='Finished' order by number desc limit 5", [$uid]), true),
  'wolfy' => array_merge(
    rows("select award, year, award_post, null thread_id, null title from Wolfy_players join Wolfy_awards on Wolfy_players.award_id=Wolfy_awards.id
      where Wolfy_players.user_id=? order by Wolfy_awards.id, year", [$uid]),
    rows("select award, year, award_post, Games.thread_id, Games.title from Wolfy_games join Wolfy_awards on Wolfy_games.award_id=Wolfy_awards.id
      join Games on Wolfy_games.game_id=Games.id join Moderators on Games.id=Moderators.game_id where Moderators.user_id=?", [$uid])),
  'wotw_threads' => array_column(rows("select thread_id from Wotw where user_id=?", [$uid]), 'thread_id'),
  'results' => array_map(fn($r) => ['result' => $r['result'], 'count' => (int) $r['count']],
    rows("select result, count from Users_result_count where user_id=?", [$uid])),
  'results_by_side' => array_map(fn($r) => ['result' => $r['result'], 'side' => $r['side'], 'count' => (int) $r['count']],
    rows("select result, side, count from Users_result_side_count where user_id=?", [$uid])),
  'games_played' => [],
  'games_modded' => [],
];

foreach ( rows("select Games.id game_id, `status`, original_id, result, role_name, `type` role_type, side, user_comment, death_phase, death_day
    from Games join Players_result on Games.id=Players_result.game_id
    join Players on Players_result.original_id=Players.user_id and Players_result.game_id=Players.game_id
    join Roles on Players.role_id=Roles.id
    where Players_result.user_id=? order by number", [$uid]) as $d ) {
  $gid = (int) $d['game_id'];
  $running = $d['status'] === 'In Progress';
  $replaced = null;
  $comment = $d['user_comment'];
  if ( (int) $d['original_id'] !== $uid ) {
    $rep = rows("select period, number, rep_comment from Replacements where game_id=? and replace_id=?", [$gid, $uid])[0] ?? null;
    $replaced = [
      'name' => one("select name from Users where id=?", [(int) $d['original_id']]),
      'on' => $rep ? substr((string) $rep['period'], 0, 1) . $rep['number'] : null,
    ];
    $comment = $rep['rep_comment'] ?? null;
  }
  $out['games_played'][] = [
    'game' => game($gid),
    'posts' => $postsIn($gid),
    'replaced' => $replaced,
    'replaced_by' => array_map(fn($r) => ['name' => $r['name'], 'on' => $r['p'] . $r['number']],
      rows("select name, substring(period,1,1) p, number from Users join Replacements on Users.id=Replacements.replace_id
        where game_id=? and user_id=? order by Replacements.id", [$gid, $uid])),
    'result' => $d['result'],
    'role_name' => $running ? null : $d['role_name'],
    'role_type' => $running ? null : $d['role_type'],
    'side' => $running ? null : $d['side'],
    'death' => $running ? null : trim($d['death_phase'] . ' ' . $d['death_day']),
    'comment' => $running ? null : $comment,
  ];
}

foreach ( rows("select Games.id game_id, Moderators.comment from Games join Moderators on Games.id=Moderators.game_id
    where Moderators.user_id=? and Games.status != 'Sub-Thread' and Games.status != 'Sign-up' and Games.number != 0
    order by Games.number", [$uid]) as $m ) {
  $out['games_modded'][] = ['game' => game($m['game_id']), 'posts' => $postsIn($m['game_id']), 'comment' => $m['comment']];
}

echo json_encode($out, JSON_PRETTY_PRINT | JSON_INVALID_UTF8_SUBSTITUTE), "\n";
