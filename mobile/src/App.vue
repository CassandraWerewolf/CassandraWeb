<script setup lang="ts">
import { defineAsyncComponent, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppNav from '@/components/AppNav.vue'
import AppStatus from '@/components/AppStatus.vue'
import { useAutoRefresh } from '@/composables/useAutoRefresh'
import { useChatPolling } from '@/composables/useChatPolling'
import { useChatStore } from '@/stores/chat'
import { useSessionStore } from '@/stores/session'

// npm run dev only: a theme switch (System / Light / Dark). The build drops it.
const DevThemeToggle = import.meta.env.DEV ? defineAsyncComponent(() => import('@/components/DevThemeToggle.vue')) : null

// Reload when the connection comes back, or after a minute away from the app.
useAutoRefresh()
// New chat messages in all your rooms: every second in a room, 5 s on the list, 30 s elsewhere.
useChatPolling()

const chat = useChatStore()
const session = useSessionStore()
const route = useRoute()
const router = useRouter()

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
    <router-view v-slot="{ Component, route }">
      <transition name="fade" mode="out-in">
        <!-- Keyed by path so moving straight from one chat room to another reloads it. -->
        <component :is="Component" :key="route.path" />
      </transition>
    </router-view>
    <AppNav />
    <AppStatus />
    <component :is="DevThemeToggle" v-if="DevThemeToggle" />
  </v-app>
</template>
