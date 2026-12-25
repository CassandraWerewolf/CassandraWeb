// The frame on the full site's page (views/SiteView.vue), for the pill's 🌐
// (components/AppNav.vue): tapping it while that page is on screen scrolls the
// site back to its top, as the other tabs do. Other screens open a page of the
// site in it (the Settings drawer: Change password).
import { ref, shallowRef } from 'vue'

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

/** Scrolls the framed site to its top (smoothly, unless Reduce Motion is on). */
export function siteFrameToTop(): void {
  try {
    siteFrame.value?.contentWindow?.scrollTo({ top: 0, behavior: 'smooth' })
  } catch {
    // Another site's page is in the frame: leave it.
  }
}
