// Swipe sideways between the tabs, as on Instagram: left for the next tab, right for
// the one before, no wrapping. The next tab slides in with the finger. The front
// page (left of Games) and Sign-ups are the ends: the page gives a little and springs
// back. The front page is the app's own tab, not the full site: a swipe onto the
// full site made Back land on the wrong page on iPhones. Right in a chat room goes
// back to the list of rooms.
//
// In a browser tab, a swipe that starts at the screen's left or right edge belongs
// to the browser (Safari's and Android's own Back and Forward): the page doesn't
// change on it. The Home Screen app has no such gesture, so there every swipe counts.
//
// Vuetify's v-drag does the moving. It drags the element holding the pages (App.vue);
// the tabs either side sit just off-screen inside it, shown only while you drag, at
// the scroll place you left them. The page itself still scrolls as before.
//
//   const swipe = usePageSwipe(area)
//   <div v-drag="swipe.drag.value" class="pages" :class="{ snap: swipe.snap.value }"
//        @transitionend="swipe.settled">
//   <div ref="area" class="page-swipe-area" :style="swipe.areaStyle.value" />
//
// The page moves only toward a side that leads somewhere: v-drag's bounds are an
// invisible area that reaches past the screen only on those sides (so in a chat room
// a swipe left stays the room's own: it shows message times). At an end tab the area
// reaches EDGE_GIVE_PX past it instead: the page shifts that far, stops, and springs
// back, so you can feel the end. On release, a long
// enough pull or a flick sends v-drag's `position` a full screen over and a CSS
// transition carries the page there; then the tab beside becomes the page. A short
// pull leaves `position` at 0: a spring back. v-drag never starts on the sign-up
// strip (its own sideways scroll) or a text box.
import { computed, nextTick, ref, type Ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { scrollByPath } from '@/router'

/** The tabs in the pill's order (components/AppNav.vue): keep the two the same. */
export const TAB_PATHS = ['/front', '/', '/chat', '/signups'] as const

/** Games: the tab shown when the app opens (/). */
const HOME_TAB = 1
/** A swipe starting this close to a side of the screen is the browser's own, in a browser tab. */
const BROWSER_EDGE_PX = 24

/** How far a tab page gives at an end (the front page, Sign-ups) before it stops. */
const EDGE_GIVE_PX = 48
/** Pulled this share of the screen width, the page changes on release. */
const GO_SHARE = 0.3
/** Or a flick: at least FLICK_MIN_PX, at FLICK_PX_PER_MS over the last FLICK_WINDOW_MS. */
const FLICK_MIN_PX = 24
const FLICK_PX_PER_MS = 0.5
const FLICK_WINDOW_MS = 100
/** The holder's slide (App.vue's translate transition). */
const SLIDE_MS = 220
/** v-drag's default cancel list, plus the sign-up strip. */
const CANCEL = 'input, textarea, select, [contenteditable="true"], .v-slide-group'

/** Vuetify's transition classes for the room leaving to the right. */
const FADE = { name: 'fade' }
const ROOM_OUT = {
  enterFromClass: 'slide-x-transition-enter-from',
  enterActiveClass: 'slide-x-transition-enter-active',
  leaveActiveClass: 'slide-x-reverse-transition-leave-active',
  leaveToClass: 'slide-x-reverse-transition-leave-to',
}

type Point = { x: number; y: number }

/**
 * Sideways swipes between the tabs (see above).
 *
 * @param area - The invisible element whose box sets how far v-drag may move the pages.
 * @returns What App.vue binds: v-drag's options, the area's style, the transition, the tab on screen and the handlers.
 */
export function usePageSwipe(area: Ref<HTMLElement | undefined>) {
  const route = useRoute()
  const router = useRouter()
  const inRoom = computed(() => route.name === 'room')
  const onTab = computed(() => !!route.meta.tab)

  /** The tab on screen: the current route's, or the last one while elsewhere. */
  const lastTab = ref(HOME_TAB)
  const tab = computed(() => {
    const i = (TAB_PATHS as readonly string[]).indexOf(route.path)
    return i >= 0 ? i : lastTab.value
  })
  router.afterEach((to) => {
    const i = (TAB_PATHS as readonly string[]).indexOf(to.path)
    if (i >= 0) lastTab.value = i
  })

  const hasNext = computed(() => onTab.value && tab.value < TAB_PATHS.length - 1)
  const hasPrev = computed(() => inRoom.value || (onTab.value && tab.value > 0))

  /** v-drag's bounds: past the screen on the sides a swipe can go, a little at a tab's ends. */
  const reach = (open: boolean) => (open ? '-100vw' : onTab.value ? `-${EDGE_GIVE_PX}px` : '0')
  const areaStyle = computed(() => ({ left: reach(hasNext.value), right: reach(hasPrev.value) }))

  const position = ref<Point>({ x: 0, y: 0 })
  /** Put the holder back with no spring (App.vue turns its transition off). */
  const snap = ref(false)
  /** While dragging a tab: the scroll then, where the tabs either side are shown. */
  const sidesTop = ref<number | null>(null)
  /** The room's transition: a slide when swiped away, else a fade. */
  const transition = ref<object>(FADE)
  /** Where a finished swipe is headed, once the slide is over. */
  let pending: (() => void) | null = null
  /**
   * A swipe is still sliding into place and swapping pages (about 0.2 s): no new
   * swipe until it's done. A fast second swipe used to interrupt the slide, so the
   * swap (and the address) never caught up: Back from the full site then landed on
   * the tab before.
   */
  const busy = ref(false)
  let samples: { t: number; x: number }[] = []

  // Where the finger came down, before v-drag sees it: a start at the edge of a
  // browser tab is the browser's Back or Forward, so the swipe changes nothing.
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
  let edgeStart = false
  window.addEventListener(
    'pointerdown',
    (e) => (edgeStart = !standalone && (e.clientX < BROWSER_EDGE_PX || e.clientX > window.innerWidth - BROWSER_EDGE_PX)),
    { capture: true, passive: true },
  )

  /** Where tab i was left scrolled, for showing it beside this one. */
  const scrollOf = (i: number) => scrollByPath.get(TAB_PATHS[i] ?? '') ?? 0

  const drag = computed(() => ({
    disabled: busy.value || (!onTab.value && !inRoom.value),
    axis: 'x' as const,
    threshold: 10,
    bounds: area.value,
    position: position.value,
    cancel: CANCEL,
    onStart() {
      samples = []
      if (onTab.value) sidesTop.value = window.scrollY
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
      const toNext = s.x < 0
      if (!far || edgeStart || (toNext ? !hasNext.value : !hasPrev.value)) return // spring back to 0

      if (inRoom.value) {
        // The room carries on to the right as it goes (its own transition).
        position.value = { x: s.x, y: 0 }
        transition.value = ROOM_OUT
        if (window.history.state?.back === '/chat') router.back()
        else router.replace('/chat')
        return
      }
      const to = TAB_PATHS[tab.value + (toNext ? 1 : -1)]
      if (!to) return
      // Slide the rest of the way; settled() swaps the pages when the slide ends.
      position.value = { x: toNext ? -window.innerWidth : window.innerWidth, y: 0 }
      busy.value = true
      pending = () => swapTo(to)
      // With Reduce Motion there's no transition, so no transitionend: swap anyway.
      setTimeout(finishSlide, SLIDE_MS + 80)
    },
  }))

  /** The slide is over: the tab beside becomes the page, at its own scroll place. */
  async function swapTo(path: string) {
    await router.replace(path) // saves this tab's scroll; App.vue shows the new tab
    await nextTick()
    snap.value = true
    position.value = { x: 0, y: 0 }
    sidesTop.value = null
    window.scrollTo(0, scrollByPath.get(path) ?? 0)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        snap.value = false
        busy.value = false
      }),
    )
  }

  /** The holder's transition finished, or was cut short (App.vue @transitionend and
   *  @transitioncancel): either way the swap goes ahead. */
  function settled(e: TransitionEvent) {
    if (e.target !== e.currentTarget || e.propertyName !== 'translate') return
    if (pending) finishSlide()
    else if (position.value.x === 0) sidesTop.value = null // sprang back
  }

  /** Swap now, once: from the transition's end, or the timer if that never comes. */
  function finishSlide() {
    const next = pending
    pending = null
    next?.()
  }

  /** The room has gone: the holder jumps back into place, no spring; next time, a fade. */
  function afterLeave() {
    if (position.value.x !== 0) {
      snap.value = true
      position.value = { x: 0, y: 0 }
    }
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        snap.value = false
        transition.value = FADE
      }),
    )
  }

  return { drag, areaStyle, transition, snap, tab, onTab, sidesTop, scrollOf, settled, afterLeave }
}
