// Cookies the login code reads and sets, without tying it to the web
// framework: the functions take the request's cookies and return the
// changes to send back (CookieChange), and the HTTP layer applies them.

/**
 * The request's cookies by name, raw: as the browser sent them, not
 * URL-decoded. The site's own cookies are plain hex or base64url; the old
 * site's cookies that hold text need phpUrlDecode.
 */
export type RequestCookies = Readonly<Record<string, string | undefined>>;

/** The options a site cookie is set with. */
export interface CookieOptions {
  path: '/';
  /** Sent over HTTPS only. */
  secure: boolean;
  /** Hidden from the page's JavaScript. */
  httpOnly: boolean;
  sameSite?: 'lax';
  domain?: string;
  /** Seconds; omitted = ends with the browser session; 0 = delete now. */
  maxAge?: number;
}

/** A Set-Cookie to send. */
export interface CookieChange {
  name: string;
  value: string;
  options: CookieOptions;
}

/** Seconds in a day. */
export const DAY_SECONDS = 86_400;

/** The site's own cookies: HTTPS only, not readable by scripts, sent on links from other sites (Lax). */
export function siteCookie(name: string, value: string, maxAge?: number): CookieChange {
  const options: CookieOptions = { path: '/', secure: true, httpOnly: true, sameSite: 'lax' };
  if (maxAge !== undefined) options.maxAge = maxAge;
  return { name, value, options };
}

/** Deletes one of the site's own cookies. */
export function deleteSiteCookie(name: string): CookieChange {
  return siteCookie(name, '', 0);
}

/**
 * A cookie value decoded as PHP's $_COOKIE did (urldecode): "+" is a space,
 * %XX is a byte, and a "%" not followed by two hex digits stays as it is.
 * The old site wrote its cookies with setcookie(), which encoded them that way.
 */
export function phpUrlDecode(raw: string): string {
  const src = Buffer.from(raw, 'utf8');
  const out: number[] = [];
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (c === 0x2b) out.push(0x20);
    else if (c === 0x25 && i + 2 < src.length && isHexDigit(src[i + 1]!) && isHexDigit(src[i + 2]!)) {
      out.push(Number.parseInt(String.fromCharCode(src[i + 1]!, src[i + 2]!), 16));
      i += 2;
    } else out.push(c);
  }
  return Buffer.from(out).toString('utf8');
}

/** True for the character code of 0-9, A-F or a-f. */
function isHexDigit(c: number): boolean {
  return (c >= 0x30 && c <= 0x39) || (c >= 0x41 && c <= 0x46) || (c >= 0x61 && c <= 0x66);
}
