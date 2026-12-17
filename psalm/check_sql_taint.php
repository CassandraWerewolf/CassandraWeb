<?php
/**
 * CI check for the php-taint job: every SQL query built from user input must
 * escape that input with quote_smart() (or pass it to db_query() as a parameter,
 * which Psalm never reports).
 *
 * Why this exists: psalm-baseline.xml accepts the SQL flows into mysql_query()
 * in werewolf/php/mysql_compat.php, because the old code escapes with
 * quote_smart() and Psalm is told not to trust that (see psalm.xml). But the
 * baseline can't tell an escaped flow from a raw one, so a new raw query would
 * pass CI. This script reads Psalm's full report (run with --ignore-baseline)
 * and fails if any TaintedSql path does not go through quote_smart().
 *
 * Usage: php psalm/check_sql_taint.php psalm-report.json
 */

if ( $argc !== 2 ) {
  fwrite(STDERR, "Usage: php {$argv[0]} psalm-report.json\n");
  exit(2);
}

$raw = @file_get_contents($argv[1]);
$issues = $raw === false ? null : json_decode($raw, true);
if ( ! is_array($issues) ) {
  // Psalm crashed or wrote something else: never pass silently.
  fwrite(STDERR, "Could not read a Psalm JSON report from {$argv[1]}.\n");
  exit(2);
}

$escaped = 0;
$raw_flows = [];
foreach ( $issues as $issue ) {
  if ( ($issue['type'] ?? '') !== 'TaintedSql' || ($issue['severity'] ?? '') !== 'error' ) {
    continue;
  }
  $labels = [];
  foreach ( $issue['taint_trace'] ?? [] as $step ) {
    if ( is_array($step) && isset($step['label']) ) {
      $labels[] = (string) $step['label'];
    }
  }
  $path = implode(' -> ', $labels);
  if ( preg_match('/\b(quote_smart|mysql_real_escape_string)\b/', $path) ) {
    $escaped++;
    continue;
  }
  // Report where the input enters our code: the first step with a file and line.
  $where = null;
  foreach ( $issue['taint_trace'] ?? [] as $step ) {
    if ( is_array($step) && isset($step['file_name'], $step['line_from']) ) {
      $where = [$step['file_name'], (int) $step['line_from']];
      break;
    }
  }
  $where ??= [$issue['file_name'] ?? '?', (int) ($issue['line_from'] ?? 0)];
  // Psalm can find several paths from one line; report each line once.
  $raw_flows["{$where[0]}:{$where[1]}"] ??= [$where[0], $where[1], $path];
}

foreach ( $raw_flows as [$file, $line, $path] ) {
  // GitHub shows ::error lines as annotations on the pull request.
  echo "::error file={$file},line={$line}::User input reaches SQL without quote_smart(). Use db_query() with ? placeholders. Path: {$path}\n";
}

$count = count($raw_flows);
echo "SQL flows from user input: {$escaped} escaped with quote_smart(); {$count} line(s) not escaped.\n";
exit($count === 0 ? 0 : 1);
