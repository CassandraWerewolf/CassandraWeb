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
import { computed, ref } from 'vue'

/** Pulled this far (px), the sheet closes on release. */
const CLOSE_PX = 96
/** Or a downward flick at this speed (px/ms) over the last FLICK_WINDOW_MS. */
const FLICK_PX_PER_MS = 0.5
const FLICK_WINDOW_MS = 100
const SPRING_MS = 200

type TouchWrap = { originalEvent: TouchEvent; touchstartY: number; touchmoveY: number }

/** True when the touch began inside something (between target and sheet) scrolled down. */
function inScrolledArea(target: EventTarget | null, sheet: EventTarget | null): boolean {
  for (let el = target as Element | null; el && el !== sheet; el = el.parentElement) {
    if (el.scrollTop > 0) return true
  }
  return false
}

export function useSheetSwipe(close: () => void) {
  const drag = ref(0)
  const dragging = ref(false)
  const springing = ref(false)
  let tracking = false
  let springTimer: ReturnType<typeof setTimeout> | undefined
  // Recent positions: a flick is judged by the last moment of movement, not the
  // average over the whole touch.
  let samples: { t: number; y: number }[] = []

  const handlers = {
    start(e: TouchWrap) {
      tracking = !inScrolledArea(e.originalEvent.target, e.originalEvent.currentTarget)
      samples = [{ t: e.originalEvent.timeStamp, y: 0 }]
    },
    move(e: TouchWrap) {
      if (!tracking) return
      dragging.value = true
      drag.value = Math.max(0, e.touchmoveY - e.touchstartY)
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
      if (drag.value > CLOSE_PX || (drag.value > 24 && speed > FLICK_PX_PER_MS)) {
        close() // keep the offset, so the sheet slides away from where the finger left it
      } else if (drag.value > 0) {
        drag.value = 0
        springing.value = true
        clearTimeout(springTimer)
        springTimer = setTimeout(() => (springing.value = false), SPRING_MS)
      }
    },
  }

  /** For the sheet's card: its offset while pulled, and the spring back. */
  const style = computed(() => {
    if (dragging.value) return { transform: `translateY(${drag.value}px)`, transition: 'none' }
    if (drag.value) return { transform: `translateY(${drag.value}px)` } // closing
    if (springing.value) return { transition: `transform ${SPRING_MS}ms ease` }
    return undefined
  })

  /** Call once the sheet has gone (after-leave), ready for next time. */
  function reset() {
    drag.value = 0
  }

  return { handlers, style, reset }
}
