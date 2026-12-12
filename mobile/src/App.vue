<script setup lang="ts">
import { onMounted } from 'vue'
import AppNav from '@/components/AppNav.vue'
import { useChatStore } from '@/stores/chat'
import { useSessionStore } from '@/stores/session'

const chat = useChatStore()
const session = useSessionStore()

// The chat badge shows on every tab, so load rooms once at start.
onMounted(() => {
  if (!session.me) session.load()
  if (!chat.loaded) chat.load()
})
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
