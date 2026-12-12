import { onBeforeUnmount, onMounted, ref } from 'vue'

// Feed-app behaviour: hidden while scrolling down, back as soon as you scroll up.
export function useScrollHide({ threshold = 8, minY = 80 }: { threshold?: number; minY?: number } = {}) {
  const hidden = ref(false)
  let lastY = 0

  function onScroll() {
    const y = window.scrollY
    const delta = y - lastY
    if (Math.abs(delta) < threshold) return
    hidden.value = delta > 0 && y > minY
    lastY = y
  }

  onMounted(() => window.addEventListener('scroll', onScroll, { passive: true }))
  onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))

  return { hidden, show: () => (hidden.value = false) }
}
