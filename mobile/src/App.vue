<script setup lang="ts">
import { watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppNav from '@/components/AppNav.vue'
import { useChatStore } from '@/stores/chat'
import { useSessionStore } from '@/stores/session'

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
  </v-app>
</template>
