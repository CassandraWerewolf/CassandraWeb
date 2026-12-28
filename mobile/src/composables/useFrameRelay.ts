// The full site's page (views/SiteView.vue) shows the main site in a frame. A touch
// inside a frame belongs to the frame's own page: the app around it never hears of
// it, so neither the tab swipe (v-drag, composables/usePageSwipe.ts) nor the pull to
// refresh (Vuetify's <v-pull-to-refresh>) would work there. The frame is the same
// site (cassandrawerewolf.com/ around cassandrawerewolf.com/m/), so the app can
// listen inside it and pass a gesture on:
//   - sideways: once the finger has moved DECIDE_PX, mostly sideways, the swipe
//     goes to v-drag as pointer events (down on the frame, so it reaches the pages'
//     holder; then move and up on the app's document, where v-drag listens);
//   - down, with the page at its top: the pull goes to <v-pull-to-refresh> as the
//     mouse events it also understands;
//   - anything else stays the page's own (scrolling, taps, links, text boxes).
// A sideways swipe that starts on something that scrolls sideways (the classic
// site's wide tables, on a phone) scrolls it first: only once it is at its end
// does the swipe move the pages. A swipe from the very edge of a browser tab is
// the browser's own Back (usePageSwipe's isBrowserEdge).
//
// The frame's page is a new document after each full page load in it, so
// SiteView calls `attach` on every load of the frame.
import { onBeforeUnmount, type Ref } from 'vue'
import { atTop, canScrollSideways, isBrowserEdge } from '@/lib/gestures'

/** How far the finger moves (px) before the gesture is decided: a swipe, a pull, or the page's. */
const DECIDE_PX = 8
/** The pointer id of a swipe passed on to v-drag (any id no real finger uses). */
const RELAY_POINTER_ID = 97_001

type Point = { x: number; y: number }
type Mode = 'page' | 'undecided' | 'swipe' | 'pull'

/**
 * Passes swipes and pulls from inside the frame to the app (see above).
 *
 * @param frame - The frame showing the main site.
 * @param pull - The <v-pull-to-refresh> element around it.
 * @returns `attach`, for each load of the frame.
 */
export function useFrameRelay(frame: Ref<HTMLIFrameElement | undefined>, pull: Ref<HTMLElement | undefined>) {
  let mode: Mode = 'page'
  let finger = -1
  let start: Point = { x: 0, y: 0 }
  let last: Point = { x: 0, y: 0 }
  let startTarget: Element | null = null
  let startAtTop = false
  let listening: AbortController | null = null

  /** A point in the frame's page, as a point on the app's screen (the frame moves while you swipe). */
  function onScreen(t: Touch): Point {
    const box = frame.value?.getBoundingClientRect()
    return { x: (box?.left ?? 0) + t.clientX, y: (box?.top ?? 0) + t.clientY }
  }

  function pointer(type: string, on: EventTarget, at: Point) {
    on.dispatchEvent(
      new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerId: RELAY_POINTER_ID,
        pointerType: 'touch',
        isPrimary: true,
        button: type === 'pointermove' ? -1 : 0,
        clientX: at.x,
        clientY: at.y,
      }),
    )
  }

  function mouse(type: string, at: Point) {
    pull.value?.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y }))
  }

  /** The finger lifted (or the touch was cut short): finish what it started. */
  function end(cancelled: boolean) {
    if (mode === 'swipe') pointer(cancelled ? 'pointercancel' : 'pointerup', document, last)
    if (mode === 'pull') {
      // A cut-short pull goes back without refreshing.
      if (cancelled) mouse('mousemove', start)
      mouse('mouseup', last)
    }
    mode = 'page'
    finger = -1
  }

  function onTouchstart(e: TouchEvent) {
    if (mode === 'swipe' || mode === 'pull') end(true) // a second finger: the page's (a pinch)
    const t = e.changedTouches[0]
    if (!t || e.touches.length !== 1) return
    finger = t.identifier
    start = last = onScreen(t)
    // The frame's own Element class, not the app's: check the node type instead.
    startTarget = (e.target as Node | null)?.nodeType === Node.ELEMENT_NODE ? (e.target as Element) : null
    startAtTop = atTop(startTarget)
    mode = isBrowserEdge(start.x) ? 'page' : 'undecided'
  }

  function onTouchmove(e: TouchEvent) {
    if (mode === 'page') return
    const t = [...e.changedTouches].find((c) => c.identifier === finger)
    if (!t) return
    last = onScreen(t)
    if (mode === 'undecided') {
      const dx = last.x - start.x
      const dy = last.y - start.y
      if (Math.hypot(dx, dy) < DECIDE_PX) return
      if (Math.abs(dx) > Math.abs(dy)) {
        mode = canScrollSideways(startTarget, dx) ? 'page' : 'swipe'
        if (mode === 'swipe' && frame.value) pointer('pointerdown', frame.value, start)
      } else {
        mode = startAtTop && dy > 0 ? 'pull' : 'page'
        if (mode === 'pull') mouse('mousedown', start)
      }
      if (mode === 'page') return
    }
    // The app moves now, not the page under the finger.
    if (e.cancelable) e.preventDefault()
    if (mode === 'swipe') pointer('pointermove', document, last)
    else mouse('mousemove', last)
  }

  function onTouchend(e: TouchEvent) {
    if (mode === 'page' || ![...e.changedTouches].some((c) => c.identifier === finger)) return
    end(e.type === 'touchcancel')
  }

  /** Listens in the frame's page now loaded (call on each load of the frame). */
  function attach() {
    listening?.abort()
    listening = null
    mode = 'page'
    let doc: Document | null = null
    try {
      doc = frame.value?.contentDocument ?? null
    } catch {
      doc = null // another site's page: nothing to listen to
    }
    if (!doc) return
    listening = new AbortController()
    const { signal } = listening
    doc.addEventListener('touchstart', onTouchstart, { passive: true, signal })
    // Not passive: once a swipe or pull is decided, the page mustn't scroll as well.
    doc.addEventListener('touchmove', onTouchmove, { passive: false, signal })
    doc.addEventListener('touchend', onTouchend, { passive: true, signal })
    doc.addEventListener('touchcancel', onTouchend, { passive: true, signal })
  }

  onBeforeUnmount(() => listening?.abort())

  return { attach }
}
