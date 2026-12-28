// Players' BGG avatars, kept on our own server (inventory:
// werewolf/php/avatar.php). BGG asks sites not to hotlink its images, so each
// avatar is fetched once and kept as a small WebP file in the avatars folder,
// which nginx serves at /avatars/. Bio.avatar holds only the file name.
//
// File names are "<user id>-<BGG avatar id>.webp". BGG gives every uploaded
// avatar a new id (avatar_id135556.png), so a refresh sees that nothing
// changed by comparing names, without downloading the picture again; a new
// picture gets a new name and URL, which lets browsers keep each file forever.

import { crc32 } from 'node:zlib';

/** Where the avatars folder is served on our site. */
export const AVATAR_URL_PREFIX = '/avatars/';
/** Our file names. Anything else is never shown or deleted. */
export const AVATAR_NAME = /^[0-9]+-[0-9]+\.webp$/;
/** The folder the files live in (the avatars volume). */
export const DEFAULT_AVATAR_DIR = '/var/lib/cassy-avatars';

/** The link for a Bio.avatar value, or null when there is no (valid) avatar. */
export function avatarUrl(file: string | null | undefined): string | null {
  return file != null && AVATAR_NAME.test(file) ? AVATAR_URL_PREFIX + file : null;
}

/** Only pictures on BGG's image servers are downloaded, never any other address. */
export function avatarLinkAllowed(link: string): boolean {
  try {
    const url = new URL(link);
    return url.protocol === 'https:' && /(^|\.)geekdo-static\.com$/.test(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** BGG's id for this picture (avatar_id135556.png → 135556); a CRC32 of the link if it has none, as PHP's crc32. */
export function bggAvatarId(link: string): string {
  const m = /avatar_id([0-9]+)\./.exec(link);
  return m?.[1] ?? String(crc32(link));
}

/** Our file name for a user's BGG avatar link. */
export function avatarFileName(userId: number, link: string): string {
  return `${userId}-${bggAvatarId(link)}.webp`;
}
