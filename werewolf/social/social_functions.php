<?php
// Shared HTML for the social pages. Site names, addresses, categories and each
// player's entry are typed in by players, so everything printed is escaped, and a
// link is made only to an http(s) or relative address (never javascript: or data:).
// Needs common.php (safe_html_url), which php/accesscontrol.php loads.

/** Player-typed text, safe inside HTML and inside a quoted attribute. */
function social_h($text): string {
  return htmlspecialchars((string) $text, ENT_QUOTES);
}

/** $text as a link to $url, or as plain text when $url is empty or not a web address. */
function social_link(string $url, string $text): string {
  $text = social_h($text);
  if ( trim($url) === '' || ! safe_html_url($url, ['http', 'https']) ) {
    return $text;
  }
  return "<a href='" . social_h($url) . "'>$text</a>";
}

/** A site's name, linked to its home page. */
function social_site_link(array $site): string {
  return social_link((string) $site['url'], (string) $site['site_name']);
}

/** A player's entry for a site, linked when the site has a personal link pattern. */
function social_user_info(array $site, string $info): string {
  $pattern = (string) $site['link'];
  if ( $pattern === '' ) {
    return social_h($info);
  }
  return social_link(str_replace('<userinfo>', $info, $pattern), $info);
}

/** The /social/site/NAME page for a site, safe inside an attribute. */
function social_site_url(string $site_name): string {
  return social_h('/social/site/' . rawurlencode($site_name));
}

/** new_user.php for a site in $mode (add, edit, delete), safe inside an attribute. */
function social_user_url(string $site_name, string $mode, string $extra = ''): string {
  $url = '/social/new_user.php?site_name=' . urlencode($site_name) . '&mode=' . urlencode($mode);
  if ( $extra !== '' ) {
    $url .= '&' . $extra;
  }
  return social_h($url);
}

/** A 404 page for a site or player name that matches nothing. Ends the request. */
function social_not_found(string $message): never {
  http_response_code(404);
  print page_header('Not found');
  print "<p>" . social_h($message) . " <a href='/social/'>See all sites</a>.</p>\n</div>\n</body>\n</html>\n";
  exit;
}

/** Is $url empty or a full http(s) address? (For what players type into new_social.php.) */
function social_valid_url(string $url): bool {
  return $url === '' || preg_match('#^https?://[^\s]+$#i', $url) === 1;
}
?>
