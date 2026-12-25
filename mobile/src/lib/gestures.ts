// Where a touch lands, for the app's own gestures (the tab swipe, composables/
// usePageSwipe.ts; the full site's frame, composables/useFrameRelay.ts): what the
// browser keeps for itself, and what under the finger scrolls first.

/** A swipe starting this close to a side of the screen is the browser's own, in a browser tab. */
const BROWSER_EDGE_PX = 24

/** The app runs from the Home Screen (no browser Back gesture there). */
const standalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

/**
 * Whether a touch at this spot belongs to the browser: within BROWSER_EDGE_PX of
 * either side, in a browser tab. Safari and Chrome use a swipe from there for Back
 * and Forward. Never true in the Home Screen app.
 *
 * @param x - The touch's distance from the screen's left side, in CSS pixels.
 * @returns True when the app should leave this swipe alone.
 */
export function isBrowserEdge(x: number): boolean {
  return !standalone() && (x < BROWSER_EDGE_PX || x > window.innerWidth - BROWSER_EDGE_PX)
}

/** CSS overflow values that let an element scroll. */
const SCROLLS = /(auto|scroll|overlay)/

/**
 * Whether something under the finger can still scroll the way a sideways move
 * pushes it: right (`dx` above 0) shows more of its left side, left more of its
 * right side. The page itself counts too, when it is wider than the screen.
 *
 * @param target - Where the touch started, in the frame's page.
 * @param dx - The finger's sideways move so far (px; above 0 is to the right).
 * @returns True when that element should scroll rather than the pages swipe.
 */
export function canScrollSideways(target: Element | null, dx: number): boolean {
  const doc = target?.ownerDocument
  const root = doc?.scrollingElement ?? null
  for (let el: Element | null = target; el; el = el.parentElement) {
    if (el.scrollWidth <= el.clientWidth + 1) continue
    const view = el.ownerDocument.defaultView
    if (el !== root && !SCROLLS.test(view?.getComputedStyle(el).overflowX ?? '')) continue
    if (dx > 0 ? el.scrollLeft > 0 : el.scrollLeft < el.scrollWidth - el.clientWidth - 1) return true
  }
  return false
}

/**
 * Whether the page under the finger is scrolled to its very top: the page and
 * every scrolling box around the touch. Only then is a pull down a refresh.
 *
 * @param target - Where the touch started, in the frame's page.
 * @returns True when nothing there is scrolled down.
 */
export function atTop(target: Element | null): boolean {
  const root = target?.ownerDocument.scrollingElement
  if (root && root.scrollTop > 0) return false
  for (let el: Element | null = target; el; el = el.parentElement) {
    if (el.scrollTop > 0) return false
  }
  return true
}
