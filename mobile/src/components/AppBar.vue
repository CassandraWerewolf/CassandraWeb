<!-- The Cassandra bar over the three tabs: one bar that stays put while the pages
     swipe sideways under it. It slides away as you scroll down and comes back as
     soon as you scroll up (Vuetify's scroll-behavior="hide"). -->
<script setup lang="ts">
import { mdiMenu } from '@mdi/js'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import CassyAvatar from './CassyAvatar.vue'
import { settingsOpen } from '@/lib/settings'
import { useLiveStore } from 'cassy-shared/queries'

// The live stream is down: what's on screen may be behind until it's back.
const live = useLiveStore()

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
    :class="{ scrolled }"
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
      <v-btn class="menu" :icon="mdiMenu" variant="text" aria-label="Settings" @click="settingsOpen = true" />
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
    background 0.25s,
    backdrop-filter 0.25s,
    border-color 0.25s !important;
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
