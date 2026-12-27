// Swipe down to close a bottom sheet, as on the phone's own sheets. Vuetify's
// v-bottom-sheet has no swipe of its own; this adds one with Vuetify's v-touch:
//
//   const swipe = useSheetSwipe(() => (open.value = false))
//   <v-bottom-sheet v-model="open" @after-leave="swipe.reset">
//     <v-card v-touch="swipe.handlers" :style="swipe.style.value">
//
// The sheet follows the finger, then on release closes if pulled far enough or
// flicked, else springs back. A pull that starts inside a scrolled-down list scrolls
// the list instead, so long sheets still scroll.
//
// { direction: 'vertical' } closes on a swipe up or down, as photo viewers do (the
// Cassandra portrait). Vuetify's v-drag was checked and does not fit: it sets
// touch-action: none on what it drags, which stops sheets from scrolling.
//
// { direction: 'right' } closes a drawer that came in from the right (Settings),
// put on the v-navigation-drawer itself with its own swipe off (touchless): Vuetify's
// only starts within 80px of the drawer's inner edge. A touch that moves up or down
// first is left alone, so the drawer still scrolls. On close the offset is dropped,
// and the drawer's own slide-out carries on from where the finger let go.
import { computed, ref } from 'vue'

/** Pulled this far (px), the sheet closes on release. */
const CLOSE_PX = 96
/** Or a downward flick at this speed (px/ms) over the last FLICK_WINDOW_MS. */
const FLICK_PX_PER_MS = 0.5
const FLICK_WINDOW_MS = 100
const SPRING_MS = 200

type TouchWrap = {
  originalEvent: TouchEvent
  touchstartX: number
  touchstartY: number
  touchmoveX: number
  touchmoveY: number
}

/** True when the touch began inside something (between target and sheet) scrolled down. */
function inScrolledArea(target: EventTarget | null, sheet: EventTarget | null): boolean {
  for (let el = target as Element | null; el && el !== sheet; el = el.parentElement) {
    if (el.scrollTop > 0) return true
  }
  return false
}

/**
 * A swipe to close a bottom sheet or a drawer (see above).
 *
 * @param close - Closes the sheet.
 * @param options - `direction`: 'down' (the default), 'vertical' (up or down), or 'right' (a drawer); see above.
 * @returns v-touch's handlers, the card's style while pulled, and reset for after-leave.
 */
export function useSheetSwipe(
  close: () => void,
  { direction = 'down' }: { direction?: 'down' | 'vertical' | 'right' } = {},
) {
  const horizontal = direction === 'right'
  const drag = ref(0)
  const dragging = ref(false)
  const springing = ref(false)
  let tracking = false
  /** Sideways swipes only: whether this touch has shown which way it's going yet. */
  let decided = false
  let springTimer: ReturnType<typeof setTimeout> | undefined
  // Recent positions: a flick is judged by the last moment of movement, not the
  // average over the whole touch.
  let samples: { t: number; y: number }[] = []

  const handlers = {
    start(e: TouchWrap) {
      tracking = horizontal || !inScrolledArea(e.originalEvent.target, e.originalEvent.currentTarget)
      decided = !horizontal
      samples = [{ t: e.originalEvent.timeStamp, y: 0 }]
    },
    move(e: TouchWrap) {
      if (!tracking) return
      const dx = e.touchmoveX - e.touchstartX
      const dy = e.touchmoveY - e.touchstartY
      if (!decided) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < 6) return
        decided = true
        // Mostly up or down: a scroll, not a swipe.
        if (Math.abs(dy) > Math.abs(dx)) {
          tracking = false
          return
        }
      }
      dragging.value = true
      drag.value = direction === 'down' ? Math.max(0, dy) : horizontal ? Math.max(0, dx) : dy
      const t = e.originalEvent.timeStamp
      samples = [...samples.filter((s) => t - s.t <= FLICK_WINDOW_MS), { t, y: drag.value }]
    },
    end() {
      if (!tracking) return
      tracking = false
      dragging.value = false
      const first = samples[0]
      const last = samples[samples.length - 1]
      const speed = first && last && last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0
      // Distance and speed in the direction of the pull (negative drag = upward)
      const pulled = Math.abs(drag.value)
      const away = Math.sign(drag.value) * speed
      if (pulled > CLOSE_PX || (pulled > 24 && away > FLICK_PX_PER_MS)) {
        // A sheet keeps the offset, so it slides away from where the finger left it.
        // A drawer drops it: its own slide-out then starts from there.
        if (horizontal) drag.value = 0
        close()
      } else if (drag.value !== 0) {
        drag.value = 0
        springing.value = true
        clearTimeout(springTimer)
        springTimer = setTimeout(() => (springing.value = false), SPRING_MS)
      }
    },
  }

  /** For the sheet's card: its offset while pulled, and the spring back. */
  const style = computed(() => {
    const transform = horizontal ? `translateX(${drag.value}px)` : `translateY(${drag.value}px)`
    if (dragging.value) return { transform, transition: 'none' }
    if (drag.value) return { transform } // closing
    if (springing.value) return { transition: `transform ${SPRING_MS}ms ease` }
    return undefined
  })

  /** Call once the sheet has gone (after-leave), ready for next time. */
  function reset() {
    drag.value = 0
  }

  return { handlers, style, reset }
}
