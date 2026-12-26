// The HTML cleaner for text that users type and the site later shows as HTML:
// chat messages, game titles and descriptions, profile fields, comments, game
// orders and automod templates. A port of safe_html() from werewolf/php/common.php.
//
// Allowed everywhere: b, i, u, br, font, color, hr, ul, ol, li, strike. A caller
// may allow more tags, e.g. ['a'] for chat or ['lynch', 'night', 'tiebreaker']
// for automod rules.
//
// The text is read with parse5, a parser that follows the HTML standard as
// browsers (and PHP's Dom\HTMLDocument) do, so tricks that fool pattern matching
// don't work. Then:
//   - script, style, svg, object, embed and similar are removed with everything
//     inside; object, param and embed (Flash) are never allowed, even if asked for;
//   - any other tag that isn't allowed is removed but its text is kept;
//   - comments are removed;
//   - an allowed tag keeps only title (hover text) and the attributes in
//     ATTRIBUTES; a link or image keeps its address only when it is http, https,
//     mailto (links only) or relative;
//   - an <iframe>, where allowed, must be a Google Calendar embed, or it is removed;
//   - a link that opens a new tab gets rel="noopener noreferrer".
// Text without a "<" can't hold a tag and is returned unchanged. An empty result
// is a single space, as before (some old columns can't be empty).
//
// One deliberate difference from the PHP: parse5 escapes < and > inside attribute
// values (&lt; &gt;), as the current HTML standard does; PHP leaves them as they
// are. Browsers read both the same, and the escaped form is the safer one.
//
// PHP's patterns let $ match just before a final newline; the ones below say so
// with \n?$, so a value the old site kept is kept here too.
import { defaultTreeAdapter, parse, parseFragment, serialize, type DefaultTreeAdapterTypes as T } from 'parse5';

const BASE_TAGS = ['b', 'i', 'u', 'br', 'font', 'color', 'hr', 'ul', 'ol', 'li', 'strike'];
const NEVER_ALLOWED = new Set(['object', 'param', 'embed']);
const DROP_WITH_CONTENT = new Set(['script', 'style', 'template', 'svg', 'math', 'object', 'embed', 'param',
  'applet', 'iframe', 'frame', 'frameset', 'noscript', 'base', 'link', 'meta', 'title', 'head']);
const ATTRIBUTES: Readonly<Record<string, readonly string[]>> = {
  a: ['href', 'target'],
  img: ['src', 'alt', 'width', 'height'],
  font: ['color', 'size', 'face'],
  iframe: ['src', 'width', 'height', 'frameborder', 'scrolling'],
};
const HTML_NS = 'http://www.w3.org/1999/xhtml';

/** PHP's parser reads <noscript> with scripting off; so does this one. */
const PARSE_OPTIONS = { scriptingEnabled: false } as const;

/** The <body> the text is parsed inside, as PHP's `$body->innerHTML = $text` does. */
const BODY = (() => {
  const html = parse('<!DOCTYPE html><html><body></body></html>', PARSE_OPTIONS).childNodes.find(isElement);
  const body = html?.childNodes.find((n): n is T.Element => isElement(n) && n.nodeName === 'body');
  if (!body) throw new Error('parse5 gave no <body>');
  return body;
})();

/** Lower case for ASCII letters only, as PHP's strtolower(). */
const asciiLower = (s: string): string => s.replace(/[A-Z]/g, (c) => c.toLowerCase());

/** True when a parse5 node is an element. */
function isElement(node: T.Node): node is T.Element {
  return defaultTreeAdapter.isElementNode(node);
}

/** Extra rules for one kind of text (BGG posts: server/src/html/postHtml.ts). */
export interface CleanOptions {
  /** Class names an allowed tag may keep; any other class is dropped. */
  classes?: ReadonlySet<string>;
  /**
   * May this image be shown? An image that may not becomes a link to it
   * (`linkText(src)`), so the page loads nothing from that address.
   */
  imageAllowed?: (src: string) => boolean;
  linkText?: (src: string) => string;
  /**
   * Our own address for an image that isn't allowed as it is (outside images,
   * src/images/external.ts), or null: it becomes a link as above. A proxied
   * image loads lazily and links to its original (unless already inside a link).
   */
  imageProxy?: (src: string) => string | null;
  /** Relative link and image addresses are made absolute against this. */
  baseUrl?: string;
}

/**
 * Clean `text`, keeping the base tags plus `extraTags` (lower-case tag names).
 * See the notes at the top of this file.
 */
export function safeHtml(text: string, extraTags: readonly string[] = [], options: CleanOptions = {}): string {
  if (!text.includes('<')) return text !== '' ? text : ' ';
  const allowed = new Set([...BASE_TAGS, ...extraTags.map(asciiLower)].filter((tag) => !NEVER_ALLOWED.has(tag)));
  const fragment = parseFragment(BODY, text, PARSE_OPTIONS);
  clean(fragment, allowed, options);
  const result = serialize(fragment, PARSE_OPTIONS);
  return result !== '' ? result : ' ';
}

/** Clean the children of `parent` in place. */
function clean(parent: T.ParentNode, allowed: ReadonlySet<string>, options: CleanOptions): void {
  for (const node of [...parent.childNodes]) {
    if (defaultTreeAdapter.isTextNode(node)) continue;
    if (!isElement(node)) {
      defaultTreeAdapter.detachNode(node); // comments and anything else that isn't an element or text
      continue;
    }
    const name = asciiLower(node.tagName);
    const isHtml = node.namespaceURI === HTML_NS;
    if (name === 'iframe' && isHtml && allowed.has('iframe') && isCalendarSrc(attribute(node, 'src') ?? '')) {
      // An allowed Google Calendar embed: keep it, attributes checked below.
    } else if (!isHtml || DROP_WITH_CONTENT.has(name)) {
      defaultTreeAdapter.detachNode(node);
      continue;
    } else if (!allowed.has(name)) {
      clean(node, allowed, options);
      unwrap(node);
      continue;
    }
    const keep = ['title', ...(ATTRIBUTES[name] ?? [])]; // title: hover text, on any allowed tag
    const classes = options.classes ? keptClasses(attribute(node, 'class'), options.classes) : '';
    node.attrs = node.attrs.filter((attr) => {
      const attrName = asciiLower(attr.name);
      return keep.includes(attrName) && attributeOk(name, attrName, attr.value);
    });
    if (classes !== '') node.attrs.push({ name: 'class', value: classes });
    if (options.baseUrl !== undefined) absolute(node, options.baseUrl);
    if (name === 'img' && options.imageAllowed) {
      const src = attribute(node, 'src');
      if (src === null || !options.imageAllowed(src)) {
        const proxied = src !== null && options.imageProxy ? options.imageProxy(src) : null;
        if (src !== null && proxied !== null) proxyImage(node, src, proxied);
        else replaceImage(node, src, options);
        continue;
      }
    }
    if (name === 'a' && attribute(node, 'target') !== null) {
      node.attrs.push({ name: 'rel', value: 'noopener noreferrer' });
    }
    clean(node, allowed, options);
  }
}

/** Is this value safe for this attribute of this (allowed) tag? */
function attributeOk(tag: string, name: string, value: string): boolean {
  switch (name) {
    case 'href':
      return isSafeUrl(value, ['http', 'https', 'mailto']);
    case 'src':
      return tag === 'iframe' ? isCalendarSrc(value) : isSafeUrl(value, ['http', 'https']);
    case 'target':
      return value === '_blank' || value === '_new';
    case 'color':
      return /^#?[a-z0-9]{1,20}\n?$/i.test(value);
    case 'size':
      return /^[+-]?[0-9]\n?$/.test(value);
    case 'face':
      return /^[a-z0-9 ,'-]{1,100}\n?$/i.test(value);
    case 'width':
    case 'height':
      return /^[0-9]{1,5}%?\n?$/.test(value);
    case 'frameborder':
      return /^[01]\n?$/.test(value);
    case 'scrolling':
      return ['yes', 'no', 'auto'].includes(asciiLower(value));
    default:
      return true; // title, alt: plain text, the serializer escapes it
  }
}

/**
 * Is `url` safe to link to: one of `schemes`, or relative? Browsers ignore spaces
 * and control characters in a scheme ("java\tscript:"), so they're removed first.
 */
export function isSafeUrl(url: string, schemes: readonly string[]): boolean {
  const plain = url.replace(/[\x00-\x20\x7f]+/g, '');
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(plain)?.[1];
  return scheme === undefined || schemes.includes(asciiLower(scheme));
}

/** Is `src` a Google Calendar embed (the only iframe the calendar guide allows)? */
export function isCalendarSrc(src: string): boolean {
  const trimmed = src.replace(/^[ \t\n\r\0\x0B]+|[ \t\n\r\0\x0B]+$/g, ''); // PHP's trim()
  return /^(https?:)?\/\/(www\.google\.com\/calendar\/|calendar\.google\.com\/calendar\/)/i.test(trimmed);
}

/** The allowed names in a class attribute, space separated ('' when none). */
function keptClasses(value: string | null, allowed: ReadonlySet<string>): string {
  if (value === null) return '';
  return [...new Set(value.split(/[\t\n\f\r ]+/).filter((c) => allowed.has(c)))].join(' ');
}

/** Make a kept href or src absolute against `base` (relative ones were allowed above). */
function absolute(node: T.Element, base: string): void {
  for (const attr of node.attrs) {
    const name = asciiLower(attr.name);
    if (name !== 'href' && name !== 'src') continue;
    try {
      attr.value = new URL(attr.value.trim(), base).href;
    } catch {
      attr.value = base;
    }
  }
}

/** An image that may not be shown: a link to it in its place (or nothing without an address). */
function replaceImage(node: T.Element, src: string | null, options: CleanOptions): void {
  if (src === null) {
    defaultTreeAdapter.detachNode(node);
    return;
  }
  const link = defaultTreeAdapter.createElement('a', HTML_NS as T.Element['namespaceURI'], [
    { name: 'href', value: src },
    { name: 'target', value: '_blank' },
    { name: 'rel', value: 'noopener noreferrer' },
  ]);
  defaultTreeAdapter.insertText(link, options.linkText ? options.linkText(src) : src);
  const parent = node.parentNode;
  if (parent) {
    defaultTreeAdapter.insertBefore(parent, link, node);
    defaultTreeAdapter.detachNode(node);
  }
}

/**
 * Show an image from our own address: `src` becomes `proxied`, it loads lazily,
 * its size attributes go (the picture was resized), and it links to `original`
 * unless it is already inside a link.
 */
function proxyImage(node: T.Element, original: string, proxied: string): void {
  const alt = attribute(node, 'alt');
  node.attrs = [{ name: 'src', value: proxied }, { name: 'alt', value: alt ?? '' }, { name: 'loading', value: 'lazy' }];
  for (let up = node.parentNode; up; up = 'parentNode' in up ? up.parentNode : null) {
    if (isElement(up) && asciiLower(up.tagName) === 'a') return;
  }
  const link = defaultTreeAdapter.createElement('a', HTML_NS as T.Element['namespaceURI'], [
    { name: 'href', value: original },
    { name: 'target', value: '_blank' },
    { name: 'rel', value: 'noopener noreferrer' },
  ]);
  const parent = node.parentNode;
  if (!parent) return;
  defaultTreeAdapter.insertBefore(parent, link, node);
  defaultTreeAdapter.detachNode(node);
  defaultTreeAdapter.appendChild(link, node);
}

/** The value of the first attribute named `name`, or null. */
function attribute(node: T.Element, name: string): string | null {
  return node.attrs.find((attr) => asciiLower(attr.name) === name)?.value ?? null;
}

/** Replace `node` with its children. */
function unwrap(node: T.Element): void {
  const parent = node.parentNode;
  if (!parent) return;
  const children = [...node.childNodes];
  for (const child of children) child.parentNode = parent;
  parent.childNodes.splice(parent.childNodes.indexOf(node), 1, ...children);
  node.childNodes = [];
  node.parentNode = null;
}
