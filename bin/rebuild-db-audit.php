<?php
// Rebuild phase 3: a read-only audit of the database before it moves to MariaDB's
// native settings (utf8mb4, strict mode, no ZEROFILL, no zero dates). It reports:
//   1. server settings;  2. tables (engine, collation, size);
//   3. text columns by character set;  4. ZEROFILL columns;
//   5. zero and part-zero dates;  6. what strict mode would start refusing;
//   7. how non-ASCII text is really stored in each latin1/utf8mb3 column;
//   8. views, routines and triggers (they are recreated under the new charset);
//   9. unique text keys that would clash under the new collation;
//  10. indexes on the columns the migrations widen.
// Every statement is a SELECT or SHOW: it changes nothing. Section 7 prints only
// counts and the non-ASCII characters themselves (never the text around them), so no
// posts, chat or private notes are shown. Run it in the dev VM's web container
// (or, for the rehearsal, against a fresh prod dump there):
//   ssh todd@172.16.69.50 'cd ~/cassy-test && docker compose exec -T web php' \
//     < bin/rebuild-db-audit.php > db-audit.txt
chdir('/var/www/html');
require_once 'setup.php';
require_once 'php/db.php';
dbConnect();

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
function q(string $name): string { return '`' . str_replace('`', '``', $name) . '`'; }
function section(string $title): void { echo "\n== $title\n"; }
function line(string ...$cells): void { echo implode(' | ', $cells), "\n"; }

$started = microtime(true);
$db = one("select database()");

section('1. Server');
foreach ( ['version', 'sql_mode', 'group_concat_max_len', 'character_set_server', 'collation_server',
    'character_set_database', 'collation_database'] as $v ) {
  line($v, (string) one("select @@$v"));
}
line('connection charset (as the site connects)', (string) one("select @@character_set_connection"));

section('2. Tables (name | engine | collation | rows (estimate) | MB)');
$tables = rows("select table_name t, engine, table_collation c, table_rows n, round((data_length + index_length) / 1048576, 1) mb
  from information_schema.tables where table_schema = ? and table_type = 'BASE TABLE' order by table_name", [$db]);
foreach ( $tables as $t ) line($t['t'], (string) $t['engine'], (string) $t['c'], (string) $t['n'], (string) $t['mb']);
$byCollation = [];
foreach ( $tables as $t ) $byCollation[$t['c']] = ($byCollation[$t['c']] ?? 0) + 1;
echo 'Tables by collation: ', json_encode($byCollation), "\n";

section('3. Text columns by character set');
$cols = rows("select table_name t, column_name c, column_type type, data_type dt, character_set_name cs, character_maximum_length len,
    is_nullable nullable, column_default def, extra
  from information_schema.columns c join information_schema.tables using (table_schema, table_name)
  where table_schema = ? and table_type = 'BASE TABLE' order by table_name, ordinal_position", [$db]);
$text = array_values(array_filter($cols, fn($c) => $c['cs'] !== null));
$byCharset = [];
foreach ( $text as $c ) $byCharset[$c['cs']] = ($byCharset[$c['cs']] ?? 0) + 1;
echo 'Text columns: ', count($text), ' ', json_encode($byCharset), "\n";

section('4. ZEROFILL columns (table.column | type)');
foreach ( $cols as $c ) if ( str_contains($c['type'], 'zerofill') ) line("$c[t].$c[c]", $c['type']);

section('5. Dates (table.column | type | nullable | default | zero | part-zero | null)');
foreach ( $cols as $c ) {
  if ( ! in_array($c['dt'], ['date', 'datetime', 'timestamp'], true) ) continue;
  $col = q($c['c']);
  $r = rows("select sum(cast($col as char) like '0000-00-00%') zero,
      sum(cast($col as char) not like '0000-00-00%' and (cast($col as char) like '%-00-%' or cast($col as char) like '____-__-00%')) part,
      sum($col is null) nul from " . q($c['t']))[0];
  line("$c[t].$c[c]", $c['type'], $c['nullable'], (string) $c['def'], (string) (int) $r['zero'], (string) (int) $r['part'], (string) (int) $r['nul']);
}

section('6a. Strict mode: NOT NULL columns with no default (an INSERT that leaves one out fails)');
foreach ( $cols as $c ) {
  if ( $c['nullable'] === 'NO' && $c['def'] === null && ! str_contains($c['extra'], 'auto_increment') ) {
    line("$c[t].$c[c]", $c['type']);
  }
}

section('6b. Strict mode: text at its column\'s full length, likely cut short before (table.column | type | rows at max)');
foreach ( $text as $c ) {
  if ( ! in_array($c['dt'], ['char', 'varchar'], true) ) continue;
  $col = q($c['c']);
  $atMax = (int) one("select count(*) from " . q($c['t']) . " where char_length($col) = ?", [(int) $c['len']]);
  if ( $atMax > 0 ) line("$c[t].$c[c]", $c['type'], (string) $atMax);
}

section('6c. Strict mode: ENUM columns holding the error value \'\' (not in their list) (table.column | rows)');
foreach ( $cols as $c ) {
  if ( $c['dt'] !== 'enum' || str_contains($c['type'], "''") ) continue;
  $col = q($c['c']);
  $bad = (int) one("select count(*) from " . q($c['t']) . " where $col = '' and $col + 0 = 0");
  if ( $bad > 0 ) line("$c[t].$c[c]", (string) $bad);
}

section('7. Non-ASCII text in latin1 / utf8mb3 columns');
echo "rows = non-ASCII rows; utf8 = of those, rows whose stored bytes are valid UTF-8 (double-encoded:\n";
echo "they show garbled, like \"Ã©\" for \"é\"); latin1 = proper latin1 text. Then the commonest characters\n";
echo "as they would read after the right fix.\n";
echo "table.column | charset | rows | utf8 | latin1 | top characters (utf8 rows) | top characters (latin1 rows)\n";
const SAMPLE = 5000;
foreach ( $text as $c ) {
  if ( $c['cs'] === 'utf8mb4' || $c['cs'] === 'binary' ) continue;
  $col = q($c['c']);
  $table = q($c['t']);
  $where = "length(convert($col using utf8mb4)) > char_length($col)";
  $nonAscii = (int) one("select count(*) from $table where $where");
  if ( $nonAscii === 0 ) continue;
  // Exact counts: the stored bytes are valid UTF-8 when converting them to UTF-8 and
  // back gives the same bytes (invalid bytes come back as "?").
  $utf8Exact = (int) one("select count(*) from $table where $where
    and convert(convert(cast($col as binary) using utf8mb4) using binary) = cast($col as binary)");
  $utf8 = 0; $latin1 = 0; $charsUtf8 = []; $charsLatin1 = []; $seen = 0;
  foreach ( rows("select cast($col as binary) b from $table where $where limit " . SAMPLE) as $r ) {
    $seen++;
    $bytes = $r['b'];
    if ( mb_check_encoding($bytes, 'UTF-8') ) {
      $utf8++;
      preg_match_all('/[^\x00-\x7F]/u', $bytes, $m);
      foreach ( $m[0] as $ch ) $charsUtf8[$ch] = ($charsUtf8[$ch] ?? 0) + 1;
    } else {
      $latin1++;
      // MariaDB's latin1 is Windows-1252, so 0x80-0x9F are curly quotes, dashes, the euro sign.
      preg_match_all('/[^\x00-\x7F]/u', mb_convert_encoding($bytes, 'UTF-8', 'Windows-1252'), $m);
      foreach ( $m[0] as $ch ) $charsLatin1[$ch] = ($charsLatin1[$ch] ?? 0) + 1;
    }
  }
  arsort($charsUtf8);
  arsort($charsLatin1);
  $top = fn(array $chars) => implode(' ', array_map(fn($ch, $n) => "{$ch}×{$n}", array_keys(array_slice($chars, 0, 10, true)), array_slice($chars, 0, 10, true)));
  $note = $seen < $nonAscii ? " (characters from the first $seen rows)" : '';
  line("$c[t].$c[c]", $c['cs'], "$nonAscii$note", (string) $utf8Exact, (string) ($nonAscii - $utf8Exact), $top($charsUtf8), $top($charsLatin1));
}

section('8. Views, routines and triggers (name | kind | character_set_client | collation_connection)');
foreach ( rows("select table_name n, character_set_client cs, collation_connection cc from information_schema.views where table_schema = ?", [$db]) as $v ) {
  line($v['n'], 'view', $v['cs'], $v['cc']);
}
foreach ( rows("select routine_name n, routine_type k, character_set_client cs, collation_connection cc from information_schema.routines where routine_schema = ?", [$db]) as $v ) {
  line($v['n'], strtolower($v['k']), $v['cs'], $v['cc']);
}
foreach ( rows("select trigger_name n, character_set_client cs, collation_connection cc from information_schema.triggers where trigger_schema = ?", [$db]) as $v ) {
  line($v['n'], 'trigger', $v['cs'], $v['cc']);
}

section('9. Unique text keys under the new collation (utf8mb4_uca1400_ai_ci: case and accents ignored)');
echo "table.index (columns) | values that would clash | rows involved\n";
$keys = [];
foreach ( rows("select s.table_name t, s.index_name i, group_concat(s.column_name order by s.seq_in_index) cols,
    sum(c.character_set_name is not null) text_cols
  from information_schema.statistics s
  join information_schema.columns c on c.table_schema = s.table_schema and c.table_name = s.table_name and c.column_name = s.column_name
  where s.table_schema = ? and s.non_unique = 0 group by s.table_name, s.index_name", [$db]) as $k ) {
  if ( (int) $k['text_cols'] === 0 ) continue;
  $parts = [];
  foreach ( explode(',', $k['cols']) as $colName ) {
    $isText = (bool) one("select character_set_name is not null from information_schema.columns
      where table_schema = ? and table_name = ? and column_name = ?", [$db, $k['t'], $colName]);
    $parts[] = $isText ? 'convert(' . q($colName) . ' using utf8mb4) collate utf8mb4_uca1400_ai_ci' : q($colName);
  }
  $group = implode(', ', $parts);
  $r = rows("select count(*) clashes, coalesce(sum(n), 0) involved from
    (select count(*) n from " . q($k['t']) . " group by $group having count(*) > 1) d")[0];
  line("$k[t].$k[i] ($k[cols])", (string) $r['clashes'], (string) $r['involved']);
}

section('10. Indexes on columns that may be widened (table.column | index | prefix length)');
foreach ( rows("select table_name t, column_name c, index_name i, sub_part p from information_schema.statistics
  where table_schema = ? and (table_name, column_name) in (('Players','role_name'), ('Game_orders','desc'), ('Game_orders','user_text'),
    ('Items','name'), ('Item_templates','name'), ('Chat_rooms','name'), ('Exits','name'), ('Bio','location'))", [$db]) as $r ) {
  line("$r[t].$r[c]", $r['i'], (string) $r['p']);
}

printf("\nDone in %.1f s.\n", microtime(true) - $started);
