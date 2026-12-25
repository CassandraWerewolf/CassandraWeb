// Mixed versions during a deploy (phase 9, plan "Serving without nginx").
//
// A deploy replaces the three api copies one at a time, so for a minute old
// and new copies answer side by side. A browser can get the new index.html
// from a new copy and then ask an old copy for the new hashed files, which
// the old copy's build doesn't have. So every copy shares one folder, the
// `web_assets` volume (CASSY_WEB_ASSETS_DIR): at start each copy adds its own
// build's versioned files (hashed names, never changed once built), and every
// copy serves those files from the shared folder. Whichever copy a browser
// reaches, every version's files are there.
//
// Layout: <dir>/web/assets/… (the site) and <dir>/m/assets/… plus
// <dir>/m/workbox-<hash>.js (the mobile app). A copy refreshes its own
// files' times at start and once a day; the jobs service deletes files whose
// time is older than 30 days (sweepSharedAssets), so the folder doesn't grow
// for ever while a running version's files are never removed.

import { randomBytes } from 'node:crypto';
import { copyFile, mkdir, readdir, rename, rm, stat, utimes } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';

/** Shared files older than this many days are deleted by the sweep. */
export const SHARED_ASSET_MAX_AGE_DAYS = 30;

/** How often a running copy refreshes its own files' times, in milliseconds (daily). */
export const SHARED_ASSET_TOUCH_MS = 86_400_000;

/** One app's build and its place in the shared folder. */
export interface AssetSource {
  /** The build folder (web/dist or mobile/dist). */
  dist: string;
  /** Its folder name under the shared folder: `web` or `m`. */
  name: 'web' | 'm';
}

/**
 * Is this file (relative to its build folder) versioned, so it belongs in the shared folder?
 *
 * @param rel - the path relative to the build folder, with `/` separators
 * @returns true for everything under `assets/` and for workbox's hashed runtime at the top
 */
export function isVersioned(rel: string): boolean {
  return rel.startsWith('assets/') || /^workbox-[0-9a-z]+\.js$/i.test(rel);
}

/**
 * Every file under a folder, as paths relative to it with `/` separators.
 *
 * @param root - the folder
 * @returns the files (none when the folder is missing)
 */
async function filesUnder(root: string): Promise<string[]> {
  try {
    const entries = await readdir(root, { recursive: true, withFileTypes: true });
    return entries.filter((e) => e.isFile()).map((e) => relative(root, join(e.parentPath, e.name)).split(sep).join('/'));
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw err;
  }
}

/**
 * Add a build's versioned files to the shared folder, and mark them as in use now.
 *
 * @param shared - the shared folder (CASSY_WEB_ASSETS_DIR)
 * @param source - the build and its name in the shared folder
 * @param now - the time to mark the files with (tests)
 * @returns how many files were added and how many were there already
 * @remarks A file already there is left as it is (same name, same content) and only
 *   gets a new time. A new file is copied to a temporary name and then renamed, so
 *   another copy starting at the same moment never serves half a file.
 */
export async function addSharedAssets(shared: string, source: AssetSource, now: Date = new Date()): Promise<{ added: number; kept: number }> {
  let added = 0;
  let kept = 0;
  for (const rel of (await filesUnder(source.dist)).filter(isVersioned)) {
    const target = join(shared, source.name, rel);
    try {
      await stat(target);
      kept++;
    } catch {
      await mkdir(dirname(target), { recursive: true });
      const temp = `${target}.tmp-${randomBytes(6).toString('hex')}`;
      await copyFile(join(source.dist, rel), temp);
      await rename(temp, target);
      added++;
    }
    await utimes(target, now, now);
  }
  return { added, kept };
}

/**
 * Delete shared files no running copy has marked for {@link SHARED_ASSET_MAX_AGE_DAYS} days.
 *
 * @param shared - the shared folder
 * @param now - the current time (tests)
 * @returns how many files were deleted
 * @remarks For the jobs service's daily run. A leftover temporary file goes the same way.
 */
export async function sweepSharedAssets(shared: string, now: Date = new Date()): Promise<number> {
  const limit = now.getTime() - SHARED_ASSET_MAX_AGE_DAYS * 86_400_000;
  let deleted = 0;
  for (const rel of await filesUnder(shared)) {
    const path = join(shared, rel);
    const info = await stat(path).catch(() => null);
    if (info && info.mtimeMs < limit) {
      await rm(path, { force: true });
      deleted++;
    }
  }
  return deleted;
}
