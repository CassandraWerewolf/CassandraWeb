// The frame on the full site's page (views/SiteView.vue), for the pill's 🌐
// (components/AppNav.vue): tapping it while that page is on screen scrolls the
// site back to its top, as the other tabs do.
import { shallowRef } from 'vue'

/** The frame showing the main site, once the full site's page has been opened. */
export const siteFrame = shallowRef<HTMLIFrameElement>()

/** Scrolls the framed site to its top (smoothly, unless Reduce Motion is on). */
export function siteFrameToTop(): void {
  try {
    siteFrame.value?.contentWindow?.scrollTo({ top: 0, behavior: 'smooth' })
  } catch {
    // Another site's page is in the frame: leave it.
  }
}
