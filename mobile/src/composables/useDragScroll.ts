// Sideways strips for a mouse: drag to scroll, and ‹ › arrows that appear when
// there is more to see that way. Touch keeps its own swipe: only a mouse drags.
//
// A drag that moves more than a few pixels swallows the click that ends it, so
// letting go over a card doesn't open it; a plain click still does.
import { onBeforeUnmount, ref, watch, type Ref } from 'vue'

const DRAG_START_PX = 5

export function useDragScroll(el: Ref<HTMLElement | null>) {
  const dragging = ref(false)
  const canLeft = ref(false)
  const canRight = ref(false)

  function update() {
    const s = el.value
    if (!s) return
    canLeft.value = s.scrollLeft > 1
    canRight.value = s.scrollLeft + s.clientWidth < s.scrollWidth - 1
  }

  let startX = 0
  let startScroll = 0
  let moved = false

  function onMove(e: PointerEvent) {
    const s = el.value
    if (!s) return
    const dx = e.clientX - startX
    if (!moved && Math.abs(dx) < DRAG_START_PX) return
    moved = true
    dragging.value = true // turns off scroll snapping while the mouse holds it
    s.scrollLeft = startScroll - dx
  }

  function onUp() {
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    dragging.value = false // snapping comes back and settles on a card
    if (moved) {
      // The click from this mouse-up would open the card under the pointer.
      el.value?.addEventListener('click', swallow, { capture: true, once: true })
      setTimeout(() => el.value?.removeEventListener('click', swallow, { capture: true }), 0)
    }
  }

  function swallow(e: Event) {
    e.preventDefault()
    e.stopPropagation()
  }

  function onDown(e: PointerEvent) {
    const s = el.value
    if (!s || e.pointerType !== 'mouse' || e.button !== 0) return
    startX = e.clientX
    startScroll = s.scrollLeft
    moved = false
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  // The cards are links: without this the browser drags the link instead.
  const noNativeDrag = (e: Event) => e.preventDefault()

  /** Move by about one card. */
  function step(dir: -1 | 1) {
    const s = el.value
    if (!s) return
    const card = s.firstElementChild as HTMLElement | null
    const gap = parseFloat(getComputedStyle(s).columnGap) || 0
    s.scrollBy({ left: dir * ((card?.offsetWidth ?? s.clientWidth * 0.8) + gap), behavior: 'smooth' })
  }

  // The strip may appear later (after loading) or go away: attach whenever it's there.
  // The observer watches the strip and its cards, so the arrows follow new cards too.
  const resize = new ResizeObserver(update)
  const children = new MutationObserver(() => {
    resize.disconnect()
    observe(el.value)
  })
  function observe(s: HTMLElement | null) {
    if (!s) return
    resize.observe(s)
    for (const c of Array.from(s.children)) resize.observe(c)
  }
  function detach(s: HTMLElement) {
    s.removeEventListener('pointerdown', onDown)
    s.removeEventListener('dragstart', noNativeDrag)
    s.removeEventListener('scroll', update)
    resize.disconnect()
    children.disconnect()
  }
  watch(
    el,
    (s, old) => {
      if (old) detach(old)
      if (!s) return
      s.addEventListener('pointerdown', onDown)
      s.addEventListener('dragstart', noNativeDrag)
      s.addEventListener('scroll', update, { passive: true })
      observe(s)
      children.observe(s, { childList: true })
      update()
    },
    { flush: 'post' },
  )
  onBeforeUnmount(() => {
    if (el.value) detach(el.value)
    onUp()
  })

  return { dragging, canLeft, canRight, step }
}
