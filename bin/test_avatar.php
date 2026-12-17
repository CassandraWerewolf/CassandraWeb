<?php
// test_avatar.php: checks the parts of werewolf/php/avatar.php that need no BGG and no
// database: which Bio values become a URL, which links may be downloaded, BGG's avatar
// ids, and turning a picture into a square WebP. In the dev VM:
//   docker compose exec -T web php /opt/werewolf/test_avatar.php
// CASSY_ROOT=/some/dir runs it against another copy of the site (default /var/www/html).

include_once (getenv('CASSY_ROOT') ?: '/var/www/html') . '/php/avatar.php';

$pass = 0;
$fail = 0;

function report(bool $ok, string $label, string $detail = ''): void {
  global $pass, $fail;
  $ok ? $pass++ : $fail++;
  printf("  %s  %s\n%s", $ok ? 'ok  ' : 'FAIL', $label, $ok || $detail === '' ? '' : "        $detail\n");
}

function same(string $label, $got, $want): void {
  report($got === $want, $label, 'want ' . var_export($want, true) . ', got ' . var_export($got, true));
}

echo "avatar_url: only our own file names\n";
same('our file', avatar_url('200-135556.webp'), '/avatars/200-135556.webp');
same('null', avatar_url(null), null);
same('empty', avatar_url(''), null);
same('old Name.jpg value', avatar_url('Denise.jpg'), null);
same('path traversal', avatar_url('../../etc/passwd'), null);
same('quote injection', avatar_url("1-2.webp' onerror='alert(1)"), null);
same('temp file', avatar_url('200-135556.webp.tmp'), null);

echo "avatar_link_allowed: BGG's image servers over https only\n";
same('BGG CDN', avatar_link_allowed('https://cf.geekdo-static.com/avatars/avatar_id135556.png'), true);
same('plain http', avatar_link_allowed('http://cf.geekdo-static.com/avatars/avatar_id1.png'), false);
same('look-alike host', avatar_link_allowed('https://geekdo-static.com.evil.example/a.png'), false);
same('other host', avatar_link_allowed('https://example.com/avatar_id1.png'), false);
same('internal address', avatar_link_allowed('https://169.254.169.254/latest'), false);
same('not a URL', avatar_link_allowed('N/A'), false);

echo "avatar_bgg_id\n";
same('BGG avatar id', avatar_bgg_id('https://cf.geekdo-static.com/avatars/avatar_id135556.png'), '135556');
same('no id: a checksum', avatar_bgg_id('https://cf.geekdo-static.com/x.png'), sprintf('%u', crc32('https://cf.geekdo-static.com/x.png')));

echo "avatar_save_webp\n";
$dir = sys_get_temp_dir() . '/test_avatar_' . getmypid();
mkdir($dir);
$make = function (int $w, int $h): string {
  $im = imagecreatetruecolor($w, $h);
  imagefill($im, 0, 0, imagecolorallocate($im, 200, 40, 40));
  ob_start();
  imagepng($im);
  return ob_get_clean();
};
foreach ( [[300, 200, 128], [64, 64, 64], [90, 400, 90]] as [$w, $h, $want] ) {
  $path = "$dir/{$w}x$h.webp";
  $ok = avatar_save_webp($make($w, $h), $path);
  $info = $ok ? getimagesize($path) : false;
  report($ok && $info && $info[0] === $want && $info[1] === $want && $info['mime'] === 'image/webp',
         "{$w}x$h becomes a {$want}x$want WebP", var_export($info, true));
  report(! file_exists("$path.tmp"), "{$w}x$h leaves no .tmp file");
}
same('not a picture', avatar_save_webp('<html>nope</html>', "$dir/bad.webp"), false);
report(! file_exists("$dir/bad.webp"), 'not a picture leaves no file');
array_map('unlink', glob("$dir/*") ?: []);
rmdir($dir);

printf("\n%d passed, %d failed\n", $pass, $fail);
exit($fail === 0 ? 0 : 1);
