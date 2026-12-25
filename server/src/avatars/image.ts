// Turning a downloaded avatar into our WebP file (inventory:
// werewolf/php/avatar.php avatar_save_webp).

import { rename, rm } from 'node:fs/promises';
import sharp from 'sharp';

/** Square, in pixels; smaller originals are not enlarged. */
export const AVATAR_SIZE = 128;
/** The WebP quality avatars are saved at (0-100). */
export const AVATAR_WEBP_QUALITY = 85;
/** Only these are read: never SVG (which can reference other files), TIFF, HEIF and the rest. */
const READABLE = new Set(['jpeg', 'png', 'gif', 'webp']);
/** A picture bigger than this many pixels isn't decoded at all. */
const MAX_PIXELS = 4096 * 4096;

/**
 * Saves the picture's center square, scaled down to AVATAR_SIZE, as WebP at
 * `path`; transparency is kept, the picture's metadata is not. Written to a
 * temporary name first, then renamed, so a half-written file is never served.
 * Returns false if it isn't a picture we read.
 */
export async function saveWebp(bytes: Uint8Array, path: string): Promise<boolean> {
  const tmp = `${path}.tmp`;
  try {
    const input = sharp(bytes, { limitInputPixels: MAX_PIXELS, failOn: 'error', pages: 1 });
    const meta = await input.metadata();
    if (!meta.format || !READABLE.has(meta.format) || !meta.width || !meta.height) return false;
    const side = Math.min(meta.width, meta.height);
    const size = Math.min(AVATAR_SIZE, side);
    await input
      .extract({ left: Math.floor((meta.width - side) / 2), top: Math.floor((meta.height - side) / 2), width: side, height: side })
      .resize(size, size)
      .webp({ quality: AVATAR_WEBP_QUALITY })
      .toFile(tmp);
    await rename(tmp, path);
    return true;
  } catch {
    await rm(tmp, { force: true });
    return false;
  }
}
