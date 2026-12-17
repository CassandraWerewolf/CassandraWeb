<script setup lang="ts">
import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppNav from '@/components/AppNav.vue'
import AppStatus from '@/components/AppStatus.vue'
import SettingsDrawer from '@/components/SettingsDrawer.vue'
import { useAutoRefresh } from '@/composables/useAutoRefresh'
import { useChatPolling } from '@/composables/useChatPolling'
import { usePageSwipe } from '@/composables/usePageSwipe'
import { useChatStore } from '@/stores/chat'
import { useSessionStore } from '@/stores/session'

// Reload when the connection comes back, or after a minute away from the app.
useAutoRefresh()
// New chat messages in all your rooms: every second in a room, 5 s on the list, 30 s elsewhere.
useChatPolling()

const chat = useChatStore()
const session = useSessionStore()
const route = useRoute()
const router = useRouter()

// Swipe sideways between tabs, and right in a chat room back to the rooms.
const swipeArea = ref<HTMLElement>()
const swipe = usePageSwipe(swipeArea)

watch(
  () => session.status,
  (status) => {
    // The chat badge shows on every tab, so load rooms as soon as you're logged in.
    if (status === 'in' && !chat.loaded) chat.load()
    // Logged out while using the app (e.g. your login expired): back to the login screen.
    if (status === 'out' && !route.meta.public) {
      router.replace({ name: 'login', query: { next: route.fullPath } })
    }
  },
  { immediate: true },
)
</script>

<template>
  <v-app>
    <!-- v-drag moves the pages with a sideways swipe (composables/usePageSwipe.ts). -->
    <div v-drag="swipe.drag.value" class="pages" :class="{ snap: swipe.snap.value }">
      <router-view v-slot="{ Component, route }">
        <transition v-bind="swipe.transition.value" mode="out-in" @after-leave="swipe.afterLeave" @after-enter="swipe.afterEnter">
          <!-- Keyed by path so moving straight from one chat room to another reloads it. -->
          <component :is="Component" :key="route.path" />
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
/* v-drag puts the pages back by setting `translate`: this makes it a spring. */
.pages {
  transition: translate 0.22s cubic-bezier(0.4, 0, 0.2, 1);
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
