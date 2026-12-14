<!-- Two notices from the home-screen app's service worker (vite-plugin-pwa), shown
     as Vuetify snackbars at the top, clear of the tab bar:
       - "You're offline" while the phone has no connection. The app itself still
         opens (the worker keeps it), but games and chat need the connection.
       - "A new version is ready" after a deploy, with Reload. It doesn't reload
         by itself, so a half-typed chat message is never lost.
     The worker looks for a new version when the app comes back to the front, and
     every hour while it stays open (a hash-routed app never does a full page load). -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useRegisterSW } from 'virtual:pwa-register/vue'

const HOUR = 60 * 60 * 1000

let registration: ServiceWorkerRegistration | undefined
let timer: ReturnType<typeof setInterval> | undefined
const checkForUpdate = () => {
  if (document.visibilityState === 'visible' && navigator.onLine) registration?.update().catch(() => {})
}

const { needRefresh, updateServiceWorker } = useRegisterSW({
  onRegisteredSW(_url, r) {
    registration = r
    timer = setInterval(checkForUpdate, HOUR)
  },
})

const offline = ref(!navigator.onLine)
const setOnline = () => (offline.value = false)
const setOffline = () => (offline.value = true)

onMounted(() => {
  window.addEventListener('online', setOnline)
  window.addEventListener('offline', setOffline)
  document.addEventListener('visibilitychange', checkForUpdate)
})
onBeforeUnmount(() => {
  window.removeEventListener('online', setOnline)
  window.removeEventListener('offline', setOffline)
  document.removeEventListener('visibilitychange', checkForUpdate)
  if (timer) clearInterval(timer)
})
</script>

<template>
  <v-snackbar
    :model-value="offline"
    location="top"
    :timeout="-1"
    color="surface-variant"
    rounded="pill"
    role="status"
  >
    <v-icon icon="mdi-wifi-off" size="18" class="me-2" />
    You're offline. Games and chat will update when you're back.
  </v-snackbar>

  <v-snackbar
    v-model="needRefresh"
    location="top"
    :timeout="-1"
    color="surface-variant"
    rounded="pill"
    role="status"
  >
    <v-icon icon="mdi-moon-waxing-crescent" size="18" class="me-2" />
    A new version of Cassandra is ready.
    <template #actions>
      <v-btn variant="text" color="primary" @click="updateServiceWorker()">Reload</v-btn>
      <v-btn variant="text" icon="mdi-close" size="small" aria-label="Later" @click="needRefresh = false" />
    </template>
  </v-snackbar>
</template>
