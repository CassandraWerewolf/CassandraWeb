<!-- Floating pill tab bar (Instagram-style). Always visible (Todd: hiding it on
     scroll got in the way); tapping the current tab scrolls back to the top. The
     tabs: the front page, Games, Chat, Sign-ups, in the swipe order (usePageSwipe's
     TAB_PATHS). The front page took the place of the full-site globe: it has its own
     link to the full site, as does Settings. -->
<script setup lang="ts">
import { mdiAccountPlus, mdiAccountPlusOutline, mdiCardsPlaying, mdiCardsPlayingOutline, mdiChat, mdiChatOutline, mdiHomeVariant, mdiHomeVariantOutline } from '@mdi/js'
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useChatStore } from '@/stores/chat'

const route = useRoute()
const router = useRouter()
const chat = useChatStore()

interface Tab {
  label: string
  to: string
  icon: string
  /** Icon when the tab is selected. */
  active: string
  badge?: number
}

const tabs = computed<Tab[]>(() => [
  { label: 'Front page', to: '/front', icon: mdiHomeVariantOutline, active: mdiHomeVariant },
  { label: 'Games', to: '/', icon: mdiCardsPlayingOutline, active: mdiCardsPlaying },
  { label: 'Chat', to: '/chat', icon: mdiChatOutline, active: mdiChat, badge: chat.unreadRoomCount },
  { label: 'Sign-ups', to: '/signups', icon: mdiAccountPlusOutline, active: mdiAccountPlus },
])

const isActive = (tab: Tab) => (tab.to === '/' ? route.path === '/' : route.path.startsWith(tab.to))

// Changing tab replaces the history entry, as swiping does (usePageSwipe), so Back
// leaves the tabs instead of retracing them. From a chat room it's a new step.
function go(tab: Tab) {
  if (route.path === tab.to) window.scrollTo({ top: 0, behavior: 'smooth' })
  else if (route.meta.tab) router.replace(tab.to)
  else router.push(tab.to)
}
</script>

<template>
  <nav v-if="!route.meta.hideNav" class="pill glass" aria-label="Main">
    <v-btn
      v-for="tab in tabs"
      :key="tab.to"
      class="tab"
      :class="{ on: isActive(tab) }"
      variant="text"
      rounded="pill"
      :aria-label="tab.badge ? `${tab.label}, ${tab.badge} unread` : tab.label"
      :aria-current="isActive(tab) ? 'page' : undefined"
      @click="go(tab)"
    >
      <v-badge
        :model-value="!!tab.badge"
        :content="tab.badge"
        color="primary"
        offset-x="-4"
        offset-y="-2"
      >
        <v-icon :icon="isActive(tab) ? tab.active : tab.icon" size="26" />
      </v-badge>
    </v-btn>
  </nav>
</template>

<style scoped>
.pill {
  position: fixed;
  z-index: 1010;
  left: 50%;
  bottom: calc(14px + env(safe-area-inset-bottom));
  transform: translateX(-50%);
  display: flex;
  gap: 4px;
  padding: 6px;
  border-radius: 999px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35);
  backdrop-filter: blur(20px) saturate(160%);
}
/* Dark: a dark shadow vanishes against the night sky, so the bar wears a steady
   moon-silver halo instead: the ring and glow of a new chat bubble, at the size of
   the light theme's shadow, all the way round. */
.v-theme--dark .pill {
  box-shadow:
    0 0 0 1px rgba(var(--v-theme-on-surface), 0.45),
    0 0 30px 2px rgba(var(--v-theme-on-surface), 0.28);
}
.tab {
  /* Vuetify buttons, shaped as the pill's 60 x 48 tabs */
  min-width: 60px;
  width: 60px;
  height: 48px;
  padding: 0;
  color: rgba(var(--v-theme-on-surface), 0.7);
  transition: background 0.2s, color 0.2s, transform 0.1s;
  /* VBtn hides overflow, which cut the top off the unread badge. */
  overflow: visible;
}
.tab.on {
  color: rgb(var(--v-theme-on-surface));
  background: rgba(var(--v-theme-on-surface), 0.1);
}
.tab:active {
  transform: scale(0.94);
}
</style>
