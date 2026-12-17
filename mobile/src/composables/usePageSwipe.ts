// Swipe sideways between the tabs, as on Instagram: left for the next tab, right for
// the one before, no wrapping. Left on Sign-ups opens the full site (like the 🌐
// button); right in a chat room goes back to the list of rooms.
//
// Vuetify's v-drag does the moving: put it on the element that holds the pages, with
// an invisible `area` element for its bounds (App.vue):
//
//   const swipe = usePageSwipe()
//   <div v-drag="swipe.drag.value" class="pages">
//     <transition v-bind="swipe.transition.value" @after-leave="swipe.afterLeave" @after-enter="swipe.afterEnter">
//   <div ref="area" class="page-swipe-area" :style="swipe.areaStyle.value" />
//
// The page follows the finger, but only toward a side that leads somewhere: the area
// reaches past the screen only on those sides, so on Games it can't move right and in
// a chat room it can't move left (the room's own swipe left shows message times). On
// release, a long enough pull or a flick changes the page; otherwise v-drag returns
// the page to `position` (0), and a CSS transition makes that a spring back.
// v-drag never starts on the sign-up strip (its own sideways scroll) or a text box;
// sheets, Settings and the portrait are outside the pages, so never part of it.
import { computed, ref, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

/** The tabs in the pill's order (components/AppNav.vue): keep the two the same. */
export const TAB_PATHS = ['/', '/chat', '/signups'] as const
export const FULL_SITE = 'https://cassandrawerewolf.com/'

/** Pulled this share of the screen width, the page changes on release. */
const GO_SHARE = 0.3
/** Or a flick: at least FLICK_MIN_PX, at FLICK_PX_PER_MS over the last FLICK_WINDOW_MS. */
const FLICK_MIN_PX = 24
const FLICK_PX_PER_MS = 0.5
const FLICK_WINDOW_MS = 100
/** v-drag's default cancel list, plus the sign-up strip. */
const CANCEL = 'input, textarea, select, [contenteditable="true"], .v-slide-group'

/** Vuetify's transition classes: the new page comes in from the side the finger came from. */
const slideClasses = (enter: string, leave: string) => ({
  enterFromClass: `${enter}-enter-from`,
  enterActiveClass: `${enter}-enter-active`,
  leaveActiveClass: `${leave}-leave-active`,
  leaveToClass: `${leave}-leave-to`,
})
const FADE = { name: 'fade' }
const TO_NEXT = slideClasses('slide-x-reverse-transition', 'slide-x-transition')
const TO_PREV = slideClasses('slide-x-transition', 'slide-x-reverse-transition')

type Point = { x: number; y: number }

export function usePageSwipe(area: Ref<HTMLElement | undefined>) {
  const route = useRoute()
  const router = useRouter()
  const tab = computed(() => (TAB_PATHS as readonly string[]).indexOf(route.path))

  /** Where a swipe left leads, if anywhere. */
  const next = computed<(() => void) | null>(() => {
    const i = tab.value
    if (i < 0) return null
    const to = TAB_PATHS[i + 1]
    return to ? () => go(to) : () => window.location.assign(FULL_SITE)
  })
  /** Where a swipe right leads, if anywhere. */
  const prev = computed<(() => void) | null>(() => {
    if (route.name === 'room') return () => go('/chat')
    const to = tab.value > 0 ? TAB_PATHS[tab.value - 1] : undefined
    return to ? () => go(to) : null
  })

  /** v-drag's bounds: past the screen only on the sides a swipe can go. */
  const areaStyle = computed(() => ({
    left: next.value ? '-100vw' : '0',
    right: prev.value ? '-100vw' : '0',
  }))

  const position = ref<Point>({ x: 0, y: 0 })
  /** Put the holder back with no spring (App.vue turns its transition off). */
  const snap = ref(false)
  const transition = ref<object>(FADE)
  let samples: { t: number; x: number }[] = []

  function go(path: string) {
    // A navigation that doesn't happen (already there, or refused): no page leaves,
    // so put the page back here.
    router.push(path).then((failed) => {
      if (failed) position.value = { x: 0, y: 0 } // springs back
    })
  }

  const drag = computed(() => ({
    disabled: !next.value && !prev.value,
    axis: 'x' as const,
    threshold: 10,
    bounds: area.value,
    position: position.value,
    cancel: CANCEL,
    onStart() {
      samples = []
    },
    onMove(s: Point) {
      const t = performance.now()
      samples = [...samples.filter((p) => t - p.t <= FLICK_WINDOW_MS), { t, x: s.x }]
    },
    onEnd(s: Point) {
      const first = samples[0]
      const last = samples[samples.length - 1]
      const speed = first && last && last.t > first.t ? (last.x - first.x) / (last.t - first.t) : 0
      const pulled = Math.abs(s.x)
      const far = pulled > window.innerWidth * GO_SHARE || (pulled > FLICK_MIN_PX && Math.sign(s.x) * speed > FLICK_PX_PER_MS)
      const lead = !far ? null : s.x < 0 ? next.value : prev.value
      if (!lead) return // v-drag returns the page to position 0: a spring back
      if (s.x < 0 && !TAB_PATHS[tab.value + 1]) return lead() // off to the full site
      // Stay where the finger let go while the page leaves, then come back for the next.
      position.value = { x: s.x, y: 0 }
      transition.value = s.x < 0 ? TO_NEXT : TO_PREV
      lead()
    },
  }))

  /**
   * The old page has gone: the holder jumps back into place, empty, so the new page
   * slides in from the far side (Vuetify's class). Springing it back would carry
   * the new page across the other way.
   */
  function afterLeave() {
    if (position.value.x === 0) return
    snap.value = true
    position.value = { x: 0, y: 0 }
  }
  /** The new page is in: springs and tab taps (a fade) are back to normal. */
  function afterEnter() {
    snap.value = false
    transition.value = FADE
  }

  return { drag, areaStyle, transition, snap, afterLeave, afterEnter }
}
