// BGG post text as the game's posts page shows it (step 5.3). The collector
// stores each post as BGG's HTML; the old page printed it as it was. Now it
// goes through the site's one cleaner (safeHtml.ts) with a BGG profile:
//   - BGG's own markup is kept: quotes (div class quote, quotetitle,
//     quotebody), paragraphs, centering, preformatted text, links, emoticons,
//     dice rolls (span class rollstring, rollinline);
//   - images are shown from BGG's image hosts; GIFs from Giphy and Tenor are
//     shown through our own address (src/images/external.ts), linking to the
//     original; any other image becomes a link to it, so opening a game's
//     posts never makes the browser load anything from another site;
//   - relative links point at boardgamegeek.com, where they came from.
import { extPath } from '../images/external.ts';
import { safeHtml } from './safeHtml.ts';

const POST_TAGS = ['p', 'div', 'span', 'center', 'pre', 'a', 'img', 'em', 'strong', 's', 'blockquote', 'sub', 'sup'];
const POST_CLASSES: ReadonlySet<string> = new Set([
  'quote', 'quotetitle', 'quotebody', 'emoticon', 'postlink', 'title', 'rollstring', 'rollinline', 'mbimg',
]);
/** Where a BGG post's relative links point. */
export const BGG_BASE = 'https://boardgamegeek.com/';

/** May the posts page show this image: https, on one of BGG's own hosts? */
export function isBggImage(src: string): boolean {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase();
  return url.protocol === 'https:'
    && (host === 'boardgamegeek.com' || host.endsWith('.boardgamegeek.com')
      || host.endsWith('.geekdo-static.com') || host.endsWith('.geekdo-images.com'));
}

/** The link text for an image that isn't shown: "[image: media.giphy.com]". */
function imageLink(src: string): string {
  try {
    return `[image: ${new URL(src).hostname}]`;
  } catch {
    return '[image]';
  }
}

/** A collected BGG post, cleaned for the posts page. */
export function postHtml(text: string): string {
  return safeHtml(text, POST_TAGS, {
    classes: POST_CLASSES,
    imageAllowed: isBggImage,
    linkText: imageLink,
    imageProxy: extPath,
    baseUrl: BGG_BASE,
  });
}
