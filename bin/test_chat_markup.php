<?php
// test_chat_markup.php: checks chat_markup() (werewolf/php/chat_rules.php), the
// Discord-style **bold** *italic* _italic_ __underline__ ~~strike~~ and line breaks for chat. In the dev VM:
//   docker compose exec -T web php /opt/werewolf/test_chat_markup.php
// CASSY_ROOT=/some/dir runs it against another copy of the site (default /var/www/html).

$root = getenv('CASSY_ROOT') ?: '/var/www/html';
include_once "$root/php/common.php";
include_once "$root/php/chat_rules.php";

$pass = 0;
$fail = 0;

/** chat_markup($in) must give $want; with $sent, the stored result (markup + safe_html) too. */
function same(string $label, string $in, string $want, ?string $sent = null): void {
  global $pass, $fail;
  $got = chat_markup($in);
  $ok = $got === $want;
  $stored = null;
  if ( $ok && $sent !== null ) {
    $stored = safe_html($got, '<a>');
    $ok = $stored === $sent;
  }
  $ok ? $pass++ : $fail++;
  printf("  %s  %s\n", $ok ? 'ok  ' : 'FAIL', $label);
  if ( ! $ok ) {
    printf("        in     %s\n        want   %s\n        got    %s\n", var_export($in, true), var_export($want, true), var_export($got, true));
    if ( $stored !== null ) {
      printf("        stored %s (want %s)\n", var_export($stored, true), var_export($sent, true));
    }
  }
}

echo "Formatting\n";
same('bold', '**Vote: Bob**', '<b>Vote: Bob</b>');
same('italic with stars', '*shrug*', '<i>shrug</i>');
same('italic with underscores', 'I _really_ think so', 'I <i>really</i> think so');
same('strike', '~~Bob~~ Alice', '<strike>Bob</strike> Alice');
same('underline', '__Day 3__ begins', '<u>Day 3</u> begins');
same('line break', "one\ntwo", 'one<br>two');
same('Windows line break', "one\r\ntwo", 'one<br>two');
same('formatting on two lines', "*nod*\n**yes**", '<i>nod</i><br><b>yes</b>');
same('single letter', '*a*', '<i>a</i>');
same('two in a line', '*nod* and **yes**', '<i>nod</i> and <b>yes</b>');
same('all three', '**bold** *italic* ~~gone~~', '<b>bold</b> <i>italic</i> <strike>gone</strike>');
same('italic inside bold', '**a *big* deal**', '<b>a <i>big</i> deal</b>');
same('bold and italic', '***both***', '<b><i>both</i></b>');
same('bold inside italic', '_a **big** deal_', '<i>a <b>big</b> deal</i>');
same('next to punctuation', 'He said (*no*).', 'He said (<i>no</i>).');
same('accented word', '*élan* _niño_', '<i>élan</i> <i>niño</i>');
same('emoji inside', '*wow 😀*', '<i>wow 😀</i>');

echo "Left as typed\n";
same('plain text', 'no markers here', 'no markers here');
same('snake_case name', 'my_user_name voted', 'my_user_name voted');
same('maths', '2*3*4 = 24', '2*3*4 = 24');
same('space inside', '* not this *', '* not this *');
same('only one marker', 'I *think so', 'I *think so');
same('single tilde is not strike', 'the ~store~', 'the ~store~');
same('double marker alone', '**', '**');
same('underscores alone', '__ and ___', '__ and ___');
same('pair across lines', "*one\ntwo*", '*one<br>two*');
same('web address', 'see https://x.com/a_b_c_d and www.y.com/_x_', 'see https://x.com/a_b_c_d and www.y.com/_x_');
same('address next to formatting', '*look* https://x.com/_a_', '<i>look</i> https://x.com/_a_');
same('inside an HTML tag', '<a href="https://x.com/_a_">*link*</a>', '<a href="https://x.com/_a_"><i>link</i></a>');
same('tilde path', 'cd ~/Projects', 'cd ~/Projects');
same('emoticon', 'ok *_* right', 'ok *_* right');
same('other faces', '~_~ and *-* and _._', '~_~ and *-* and _._');
same('face next to formatting', 'ok *_* **really**', 'ok *_* <b>really</b>');
same('numbers next to markers still format', '**Day 3** and __Room 12__', '<b>Day 3</b> and <u>Room 12</u>');

echo "Stored result (chat_markup, then safe_html)\n";
same('bold survives safe_html', '**hi**', '<b>hi</b>', '<b>hi</b>');
same('no formatting across a tag; safe_html strips the attribute', '*<b onmouseover="x">hi</b>*', '*<b onmouseover="x">hi</b>*', '*<b>hi</b>*');
same('line break survives safe_html', "one\ntwo", 'one<br>two', 'one<br>two');
same('typed HTML still works', '<i>old</i> and *new*', '<i>old</i> and <i>new</i>', '<i>old</i> and <i>new</i>');

printf("\n%d passed, %d failed\n", $pass, $fail);
exit($fail ? 1 : 0);
