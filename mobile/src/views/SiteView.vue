<!-- The full site: the pill's 🌐, the tab furthest right. The main site itself
     (cassandrawerewolf.com/, not a version of it), in a frame filling the screen
     below the phone's status bar (no Cassandra bar here: the site's menu is at the
     top; usePageSwipe slides the bar away), so the app's ways still work there: swipe right to go back to Sign-ups,
     pull down at the top to reload it. It opens on the front page the first time;
     after that it stays wherever you browsed to while the app is open (App.vue keeps
     it mounted, as the other tabs).
     The site knows it is framed (web/src/lib/appFrame.ts): it hides its "new mobile
     experience" banner, opens other sites in a new tab and links into the app in the
     app itself. Touches inside the frame reach the app through
     composables/useFrameRelay.ts. -->
<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { useFrameRelay } from '@/composables/useFrameRelay'
import type { PullToRefreshLoad } from '@/lib/pullToRefresh'
import { siteFrame, siteStart } from '@/lib/siteFrame'

/** The page it opens on (read once: later, the frame keeps wherever you browsed to). */
const src = siteStart.value

/** A pull's reload gives up waiting after this long (ms): the spinner goes. */
const RELOAD_WAIT_MS = 15_000

const frame = ref<HTMLIFrameElement>()
const pullEl = ref<{ $el: HTMLElement }>()
const pullRoot = ref<HTMLElement>()
const relay = useFrameRelay(frame, pullRoot)
/** A page is loading in the frame (the first, a link followed, or a reload). */
const loading = ref(true)
let reloaded: (() => void) | null = null

/** Room at the foot of the site for the pill, which floats over the frame's bottom. */
function makeRoomForPill(doc: Document) {
  const pill = document.querySelector('nav.pill')
  const box = frame.value?.getBoundingClientRect()
  if (!pill || !box) return
  const covered = box.bottom - pill.getBoundingClientRect().top + 12
  // Set through the style object: the site's Content Security Policy refuses style attributes.
  if (covered > 0) doc.body.style.paddingBottom = `${Math.ceil(covered)}px`
}

/** Each page loaded in the frame: listen in it, and know when it starts to leave. */
function onLoad() {
  siteFrame.value = frame.value
  pullRoot.value = pullEl.value?.$el
  loading.value = false
  reloaded?.()
  reloaded = null
  relay.attach()
  try {
    const win = frame.value?.contentWindow
    const doc = frame.value?.contentDocument
    if (!win || !doc) return
    makeRoomForPill(doc)
    win.addEventListener('pagehide', () => (loading.value = true), { once: true })
  } catch {
    // Another site's page (the site opens those in a new tab, so not expected).
  }
}

/** Pulled down at the top: load the page again, the spinner showing until it has. */
function refresh({ done }: PullToRefreshLoad) {
  const timer = setTimeout(() => {
    reloaded = null
    done('error')
  }, RELOAD_WAIT_MS)
  reloaded = () => {
    clearTimeout(timer)
    done('ok')
  }
  try {
    frame.value?.contentWindow?.location.reload()
  } catch {
    if (frame.value) frame.value.src = frame.value.src
  }
}

onBeforeUnmount(() => {
  if (siteFrame.value === frame.value) siteFrame.value = undefined
})
</script>

<template>
  <v-pull-to-refresh ref="pullEl" class="site" @load="refresh">
    <div class="holder">
      <v-progress-linear v-if="loading" class="loading" indeterminate color="primary" height="2" absolute />
      <iframe ref="frame" class="frame" :src="src" title="Cassandra's full site" @load="onLoad" />
    </div>
  </v-pull-to-refresh>
</template>

<style scoped>
/* From under the phone's status bar (App.vue's .tab.bare leaves room for it) to the
   bottom of the screen; the site scrolls inside the frame, the app's page doesn't. */
.site,
.holder {
  height: calc(100dvh - env(safe-area-inset-top));
}
.holder {
  position: relative;
}
.frame {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: #f5f5ff; /* the classic site's lavender, before its page paints */
}
.loading {
  top: 0;
  z-index: 1;
}
</style>
