// The frame on the full site's page (views/SiteView.vue), for the pill's 🌐
// (components/AppNav.vue): tapping it while that page is on screen scrolls the
// site back to its top, as the other tabs do. Other screens open a page of the
// site in it (the Settings drawer: Change password), or go to the tab (the
// "Open the full site" links), so the player stays in the installed app.
import { ref, shallowRef } from 'vue'
import type { Router } from 'vue-router'

/** The frame showing the main site, once the full site's page has been opened. */
export const siteFrame = shallowRef<HTMLIFrameElement>()

/** The page the frame opens on when it is first shown: the front page, unless a screen asked for another. */
export const siteStart = ref('/')

/**
 * Shows a page of the main site in the frame: at once if the frame is already
 * open, else as the page it opens on. The caller then goes to the full site's tab.
 *
 * @param path - The site's address, from the site's root (e.g. /password).
 */
export function openOnSite(path: string): void {
  try {
    const win = siteFrame.value?.contentWindow
    if (win) {
      win.location.assign(path)
      return
    }
  } catch {
    // Another site's page is in the frame: start it over on ours.
  }
  siteStart.value = path
}

/**
 * Goes to the full site's tab, optionally on a given page of the site. From
 * another tab it replaces that tab in the history, as the pill does; from a
 * screen of its own (the login screen, a chat room) it is a step forward, so
 * Back returns there.
 *
 * @param router - The app's router.
 * @param path - A page of the site to show (e.g. /password); none keeps the page the tab is on.
 * @returns The navigation.
 */
export function showSite(router: Router, path?: string): Promise<unknown> {
  if (path !== undefined) openOnSite(path)
  return router.currentRoute.value.meta.tab ? router.replace('/site') : router.push('/site')
}

/** Scrolls the framed site to its top (smoothly, unless Reduce Motion is on). */
export function siteFrameToTop(): void {
  try {
    siteFrame.value?.contentWindow?.scrollTo({ top: 0, behavior: 'smooth' })
  } catch {
    // Another site's page is in the frame: leave it.
  }
}
