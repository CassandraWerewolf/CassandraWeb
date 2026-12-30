<script setup lang="ts">
import { computed, nextTick, ref, watch, watchEffect, type ComponentPublicInstance } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppBar from '@/components/AppBar.vue'
import AppNav from '@/components/AppNav.vue'
import AppStatus from '@/components/AppStatus.vue'
import SettingsDrawer from '@/components/SettingsDrawer.vue'
import { useAutoRefresh } from '@/composables/useAutoRefresh'
import { TAB_PATHS, usePageSwipe } from '@/composables/usePageSwipe'
import { useChatStore } from '@/stores/chat'
import { useLiveStore } from 'cassy-shared/queries'
import { usePushStore } from '@/stores/push'
import { useSessionStore } from '@/stores/session'
import HomeView from '@/views/HomeView.vue'
import ChatListView from '@/views/ChatListView.vue'
import SignupsView from '@/views/SignupsView.vue'
import SiteView from '@/views/SiteView.vue'

// Reload while the live stream is down, when the connection comes back, and on coming back to the app.
useAutoRefresh()
// The live stream: new chat lines, votes and orders arrive as they happen.
useLiveStore().start({ loggedOut: false, onUserChange: 'reload' })

// Made here so the chat list (and the tab bar's badge) loads as soon as you're logged in.
useChatStore()
const session = useSessionStore()
const route = useRoute()
const router = useRouter()

// Swipe sideways between tabs, and right in a chat room back to the rooms.
const swipeArea = ref<HTMLElement>()
const swipe = usePageSwipe(swipeArea)

// The tabs, in TAB_PATHS order, kept mounted: the one on screen is the page; while
// you drag, the ones either side show beside it, scrolled to where you left them.
const TAB_VIEWS = [HomeView, ChatListView, SignupsView, SiteView]
const tabEls: HTMLElement[] = []
const setTabEl = (i: number) => (el: Element | ComponentPublicInstance | null) => {
  if (el instanceof HTMLElement) tabEls[i] = el
}
const isBeside = (i: number) => swipe.sidesTop.value !== null && Math.abs(i - swipe.tab.value) === 1
const shown = (i: number) => swipe.onTab.value && (i === swipe.tab.value || isBeside(i))
const besideStyle = (i: number) => (isBeside(i) ? { top: `${swipe.sidesTop.value}px` } : undefined)
// The full site loads only once it is first shown (opened, or beside Sign-ups as
// you swipe toward it); then it stays, wherever you browsed to.
const SITE_TAB = TAB_PATHS.indexOf('/site')
const siteOpened = ref(false)
watchEffect(() => {
  if (shown(SITE_TAB)) siteOpened.value = true
})
const mounts = (i: number) => i !== SITE_TAB || siteOpened.value
/** The tabs to render: all when logged in; logged out, only the full site's (the login screen links to it). */
const tabsShown = computed(() =>
  session.status === 'in' ? TAB_VIEWS.map((_, i) => i) : session.status === 'out' ? [SITE_TAB] : [],
)
watch(swipe.sidesTop, async (top) => {
  if (top === null) return
  await nextTick() // now shown: scroll each to where it was left
  for (const i of [swipe.tab.value - 1, swipe.tab.value + 1]) {
    const el = tabEls[i]
    if (el) el.scrollTop = swipe.scrollOf(i)
  }
})

watch(
  () => session.status,
  (status) => {
    // Logged out while using the app (e.g. your login expired): back to the login screen.
    // Not before the first screen is chosen (no matched route yet): the router's own
    // guard handles that one, keeping the address you opened as `next`.
    if (status === 'out' && route.matched.length && !route.meta.public) {
      router.replace({ name: 'login', query: { next: route.fullPath } })
    }
    // Logged in elsewhere in this browser (the main site, another tab) while on the
    // login screen: on to where you were headed.
    if (status === 'in' && route.name === 'login') {
      const next = route.query.next
      router.replace(typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : '/')
    }
  },
  { immediate: true },
)

// Once logged in, check this phone's notifications against the server (it re-adds
// the subscription, which is safe to repeat, so the device list stays right).
const push = usePushStore()
watch(
  () => session.status,
  (status) => {
    if (status === 'in') push.check().catch(() => {})
  },
  { immediate: true },
)
</script>

<template>
  <v-app>
    <!-- One Cassandra bar for the tabs: it stays put while they swipe under it. -->
    <AppBar v-if="session.status === 'in' && swipe.onTab.value" :away="swipe.barAway.value" :follows="swipe.barFollows.value" />
    <!-- v-drag moves the pages with a sideways swipe (composables/usePageSwipe.ts). -->
    <div
      v-drag="swipe.drag.value"
      class="pages"
      :class="{ snap: swipe.snap.value }"
      @transitionend="swipe.settled"
      @transitioncancel="swipe.settled"
    >
      <!-- Logged out, only the full site's tab (open to all, as the site is). -->
      <section
        v-for="i in tabsShown"
        v-show="shown(i)"
        :key="i"
        :ref="setTabEl(i)"
        class="tab"
        :class="{ bare: i === SITE_TAB, before: isBeside(i) && i < swipe.tab.value, after: isBeside(i) && i > swipe.tab.value }"
        :style="besideStyle(i)"
        :aria-hidden="i !== swipe.tab.value || undefined"
      >
        <component :is="TAB_VIEWS[i]" v-if="mounts(i)" />
      </section>
      <!-- Other screens: a chat room, the login screen. -->
      <router-view v-slot="{ Component, route: page }">
        <transition v-bind="swipe.transition.value" mode="out-in" @after-leave="swipe.afterLeave">
          <!-- Keyed by path so moving straight from one chat room to another reloads it. -->
          <component :is="Component" v-if="!page.meta.tab" :key="page.path" />
        </transition>
      </router-view>
    </div>
    <div ref="swipeArea" class="page-swipe-area" :style="swipe.areaStyle.value" aria-hidden="true" />
    <AppNav />
    <AppStatus />
    <SettingsDrawer />
  </v-app>
</template>

<style scoped>
/* v-drag marks what it drags as a handle: a grab cursor and touch-action: none, which
   would stop the pages scrolling. Up-and-down stays the browser's, as on the chat
   stream; only sideways moves reach v-drag. */
.pages[data-v-drag-handle] {
  touch-action: pan-y;
  cursor: auto;
}
/* v-drag puts the pages back by setting `translate`: this makes it a spring, and
   the slide the rest of the way after a swipe. At least a screen tall, so a swipe
   below a short page (a few chat rooms) still reaches v-drag. */
.pages {
  position: relative;
  min-height: 100dvh;
  transition: translate 0.22s cubic-bezier(0.4, 0, 0.2, 1);
}
/* Room for the Cassandra bar (AppBar.vue, 52 high) above each tab. */
.tab {
  padding-top: calc(52px + env(safe-area-inset-top));
}
/* The full site has no bar: only the phone's status bar and notch to clear. */
.tab.bare {
  padding-top: env(safe-area-inset-top);
}
/* The tabs either side, while dragging: a screen's worth, just off each edge. */
.tab.before,
.tab.after {
  position: absolute;
  left: 0;
  width: 100%;
  height: 100lvh;
  overflow: hidden;
  pointer-events: none;
}
.tab.before {
  translate: -100% 0;
}
.tab.after {
  translate: 100% 0;
}
/* Those tabs reach past the screen's edges: no sideways scrolling because of them.
   clip, not hidden, so the page still scrolls. */
.v-application {
  overflow-x: clip;
}
.pages[data-v-dragging],
.pages.snap {
  transition: none;
  box-shadow: none;
}
/* v-drag's bounds (see usePageSwipe): never seen or touched. */
.page-swipe-area {
  position: fixed;
  top: 0;
  bottom: 0;
  visibility: hidden;
  pointer-events: none;
}
</style>
