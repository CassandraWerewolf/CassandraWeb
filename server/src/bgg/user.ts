// BGG users through the XML API: a user's avatar link (inventory:
// werewolf/php/avatar.php avatar_bgg_link), and whether a name exists
// (bin/bgg/check_bgg_user.pl; step 5.5b).

import { XMLParser } from 'fast-xml-parser';
import { bggFetch, type BggGetOptions } from './client.ts';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_', processEntities: true });

/**
 * The avatar link in a /xmlapi2/user answer: a URL, '' when the user has none
 * ("N/A"), false when BGG says there is no such user (older API versions
 * answered an unknown name with 200 and an empty id), or null when the answer
 * isn't a user at all.
 */
export function avatarLinkFromXml(xml: string): string | false | null {
  let doc: unknown;
  try {
    doc = parser.parse(xml);
  } catch {
    return null;
  }
  const user = (doc as { user?: Record<string, unknown> } | null)?.user;
  if (!user || typeof user !== 'object') return null;
  const id = String(user['@_id'] ?? '').trim();
  if (id === '') return false;
  const avatar = user.avatarlink as Record<string, unknown> | undefined;
  const link = String(avatar?.['@_value'] ?? '').trim();
  return link === '' || link === 'N/A' ? '' : link;
}

/**
 * The avatar link BGG has for this user: a URL, '' when they have none, false
 * when BGG has no such user (it answers 404: every name in Users came from a
 * BGG account, so the account was deleted), or null when BGG couldn't be
 * asked (down, rate limit, no token).
 */
export async function bggAvatarLink(bggName: string, token: string | null, options: Omit<BggGetOptions, 'bearer'> = {}): Promise<string | false | null> {
  if (!token) return null;
  const answer = await bggFetch(`https://boardgamegeek.com/xmlapi2/user?name=${encodeURIComponent(bggName)}`, { ...options, bearer: token });
  if (answer === null) return null;
  if (answer.status === 404) return false;
  if (answer.status !== 200 || answer.body === null) return null;
  return avatarLinkFromXml(new TextDecoder().decode(answer.body));
}

/** found (with the name as BGG spells it), missing (BGG has no such user), or unknown (BGG couldn't be asked). */
export type UserCheck = { kind: 'found'; name: string } | { kind: 'missing' } | { kind: 'unknown' };
/** Looks a user name up on BGG. */
export type UserChecker = (bggName: string) => Promise<UserCheck>;

/** What a /xmlapi2/user answer says about a name. */
export function userFromXml(xml: string): UserCheck {
  let doc: unknown;
  try {
    doc = parser.parse(xml);
  } catch {
    return { kind: 'unknown' };
  }
  const user = (doc as { user?: Record<string, unknown> } | null)?.user;
  if (!user || typeof user !== 'object') return { kind: 'unknown' };
  const id = String(user['@_id'] ?? '').trim();
  const name = String(user['@_name'] ?? '').trim();
  // Older API versions answered an unknown name with 200 and an empty id.
  return id === '' || name === '' ? { kind: 'missing' } : { kind: 'found', name };
}

/**
 * Does BGG know this user name? Asked before a moderator adds a player who has
 * no account yet (the old page read the profile page through check_bgg_user.pl).
 */
export async function bggUserCheck(bggName: string, token: string | null, options: Omit<BggGetOptions, 'bearer'> = {}): Promise<UserCheck> {
  if (!token) return { kind: 'unknown' };
  const answer = await bggFetch(`https://boardgamegeek.com/xmlapi2/user?name=${encodeURIComponent(bggName)}`, { ...options, bearer: token });
  if (answer === null) return { kind: 'unknown' };
  if (answer.status === 404) return { kind: 'missing' };
  if (answer.status !== 200 || answer.body === null) return { kind: 'unknown' };
  return userFromXml(new TextDecoder().decode(answer.body));
}

/**
 * The real user check, through BGG's XML API.
 * @param token - BGG's XML API token, or null (then BGG can't be asked: unknown).
 */
export const realUserChecker = (token: string | null): UserChecker => (bggName) => bggUserCheck(bggName, token);
