<?php
// Escaping helpers with no side effects (no database, no output), so any file can
// load them, including php/remote_call.php, which a page can load before common.php.
// common.php loads this file too, so pages keep getting these functions from it.

/**
 * The current page's own path, safe to print inside an HTML attribute,
 * e.g. <form action='<?=self_url()?>'>.
 *
 * Uses SCRIPT_NAME, not PHP_SELF: PHP_SELF also holds any extra path a
 * visitor adds after the script name (/page.php/anything), which made it
 * an XSS vector. Escaped as well, as a second line of defense.
 */
function self_url(): string {
  return htmlspecialchars($_SERVER['SCRIPT_NAME'] ?? '', ENT_QUOTES);
}

/**
 * Any PHP value as a JavaScript literal, safe inside a <script> block,
 * e.g. var myURL = <?=js_value($_SERVER['REQUEST_URI'])?>;
 * Do NOT wrap the result in quotes: json_encode() adds them for strings.
 * Put a ; or other text after ?>, because PHP drops a newline that
 * directly follows ?>.
 *
 * @psalm-taint-escape html
 * @psalm-taint-escape has_quotes
 */
function js_value(mixed $value): string {
  return (string) json_encode($value, JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_QUOT | JSON_HEX_AMP);
}
?>
