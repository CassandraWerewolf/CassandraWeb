// A BGG user's avatar link, from the XML API (inventory: werewolf/php/avatar.php
// avatar_bgg_link).

import { XMLParser } from 'fast-xml-parser';
import { bggGet, type BggGetOptions } from './client.ts';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', processEntities: true });

/**
 * The avatar link in a /xmlapi2/user answer: a URL, '' when the user has none
 * ("N/A"), or null when the answer isn't a known user.
 */
export function avatarLinkFromXml(xml: string): string | null {
  let doc: unknown;
  try {
    doc = parser.parse(xml);
  } catch {
    return null;
  }
  const user = (doc as { user?: Record<string, unknown> } | null)?.user;
  if (!user || typeof user !== 'object') return null;
  // An unknown name answers 404; older API versions sent 200 with an empty id.
  const id = String(user['@_id'] ?? '').trim();
  if (id === '') return null;
  const avatar = user.avatarlink as Record<string, unknown> | undefined;
  const link = String(avatar?.['@_value'] ?? '').trim();
  return link === '' || link === 'N/A' ? '' : link;
}

/**
 * The avatar link BGG has for this user: a URL, '' when they have none, or
 * null when BGG couldn't be asked (down, rate limit, no token, unknown user).
 */
export async function bggAvatarLink(bggName: string, token: string | null, options: Omit<BggGetOptions, 'bearer'> = {}): Promise<string | null> {
  if (!token) return null;
  const body = await bggGet(`https://boardgamegeek.com/xmlapi2/user?name=${encodeURIComponent(bggName)}`, { ...options, bearer: token });
  return body === null ? null : avatarLinkFromXml(new TextDecoder().decode(body));
}
