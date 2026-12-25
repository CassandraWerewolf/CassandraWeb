<!-- The Cassandra bar over the tabs: one bar that stays put while the pages swipe
     sideways under it. It slides away as you scroll down and comes back as soon as
     you scroll up (Vuetify's scroll-behavior="hide"). The full site's tab has none
     (the site's menu is at the top there): between it and Sign-ups the bar slides up
     and fades with the swipe (`away`, from usePageSwipe). -->
<script setup lang="ts">
import { mdiMenu } from '@mdi/js'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import CassyAvatar from './CassyAvatar.vue'
import { settingsOpen } from '@/lib/settings'
import { useLiveStore } from 'cassy-shared/queries'
import { useSessionStore } from '@/stores/session'

const props = withDefaults(
  defineProps<{
    /** How far the bar is out of sight for the tab swipe: 0 all there, 1 gone. */
    away?: number
    /** The bar follows the finger (no transition), rather than sliding into place. */
    follows?: boolean
  }>(),
  { away: 0, follows: false },
)

// Up by its own height and fading, as far as the swipe has gone. `translate`, not
// `transform`: Vuetify moves the bar with transform when you scroll.
const swipeStyle = computed(() =>
  props.away ? { translate: `0 ${-100 * props.away}%`, opacity: String(1 - props.away) } : undefined,
)

// The live stream is down: what's on screen may be behind until it's back.
const live = useLiveStore()
// Your password needs changing (the Settings drawer says why): a dot on ☰.
const session = useSessionStore()

// Clear at the top of a page; frosted once the page scrolls under it.
const scrolled = ref(false)
// false while the bar is away (Vuetify sets it as you scroll).
const shown = ref(true)
const onScroll = () => (scrolled.value = window.scrollY > 8)
onMounted(() => {
  onScroll()
  window.addEventListener('scroll', onScroll, { passive: true })
})
onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))
</script>

<template>
  <!-- 52 high, as is the room left for it above each tab (App.vue, .tab).
       order 1: the Settings drawer is placed first, so it keeps the full height. -->
  <v-app-bar
    class="app-bar"
    v-model="shown"
    :class="{ scrolled, follows, gone: away >= 1 }"
    :style="swipeStyle"
    :inert="away >= 1 || undefined"
    height="52"
    color="transparent"
    flat
    order="1"
    scroll-behavior="hide"
    scroll-threshold="60"
  >
    <div class="inner">
      <div class="brand display">
        <CassyAvatar />
        Cassandra
      </div>
      <v-fade-transition>
        <span v-if="!live.up" class="reconnecting" role="status">
          <v-progress-circular indeterminate size="12" width="2" />
          Reconnecting
        </span>
      </v-fade-transition>
      <!-- Settings (theme, times, log out): the drawer in App.vue. -->
      <v-btn
        class="menu"
        variant="text"
        icon
        :aria-label="session.me?.passwordBreached ? 'Settings: please change your password' : 'Settings'"
        @click="settingsOpen = true"
      >
        <v-badge :model-value="!!session.me?.passwordBreached" dot color="warning">
          <v-icon :icon="mdiMenu" />
        </v-badge>
      </v-btn>
    </div>
  </v-app-bar>
  <!-- With the bar away, the phone's status bar keeps a solid background (Home Screen
       installs draw the page under it). Zero high in a browser tab. -->
  <div v-show="!shown" class="status-cover" aria-hidden="true" />
</template>

<style scoped>
.app-bar {
  padding-top: env(safe-area-inset-top);
  border-bottom: 1px solid transparent;
  transition:
    transform 0.2s ease,
    translate 0.22s cubic-bezier(0.4, 0, 0.2, 1),
    opacity 0.22s cubic-bezier(0.4, 0, 0.2, 1),
    visibility 0s linear 0s,
    background 0.25s,
    backdrop-filter 0.25s,
    border-color 0.25s !important;
}
/* Gone on the full site's tab: hidden once its slide has finished. */
.app-bar.gone {
  visibility: hidden;
  transition:
    transform 0.2s ease,
    translate 0.22s cubic-bezier(0.4, 0, 0.2, 1),
    opacity 0.22s cubic-bezier(0.4, 0, 0.2, 1),
    visibility 0s linear 0.22s !important;
}
/* Under the finger: no lag behind it. */
.app-bar.follows {
  transition: none !important;
}
/* Reduce Motion: the bar switches, no slide (these rules outrank main.css's). */
@media (prefers-reduced-motion: reduce) {
  .app-bar,
  .app-bar.gone {
    transition: none !important;
  }
}
.app-bar.scrolled {
  background: rgba(var(--v-theme-background), 0.72) !important;
  backdrop-filter: blur(18px) saturate(160%);
  border-bottom-color: rgba(var(--v-theme-on-surface), 0.06);
}
.app-bar :deep(.v-toolbar__content) {
  justify-content: center;
}
.inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  max-width: 640px;
  padding: 0 16px;
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 1.3rem;
  font-weight: 650;
}
.menu {
  margin-right: -8px;
}
.reconnecting {
  margin-left: auto;
  margin-right: 4px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: 99px;
  font-size: 0.72rem;
  font-weight: 600;
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgba(var(--v-theme-on-surface), 0.7);
}
.status-cover {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: env(safe-area-inset-top);
  z-index: 1005;
  background: rgb(var(--v-theme-background));
  pointer-events: none;
}
</style>
