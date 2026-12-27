<!-- The "You're offline" notice from the home-screen app's service worker
     (vite-plugin-pwa), shown as a Vuetify snackbar at the top, clear of the tab bar.
     The app itself still opens offline (the worker keeps it), but games and chat
     need the connection; they reload when it comes back (composables/useAutoRefresh.ts).
     It also registers the worker (production builds only) and runs the update rule
     (lib/appUpdate.ts): after a deploy the app reloads itself when nothing is being
     typed and no sheet is open, else when you next come back to it, after saying
     "Updating Cassandra…" for 2 seconds. The worker looks
     for a new version when the app comes back to the front, and every hour while it
     stays open (moving between screens never loads a whole page). -->
<script setup lang="ts">
import { mdiWifiOff } from '@mdi/js'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { announceThenReload, pageBusy, updateReloader } from '@/lib/appUpdate'

const HOUR = 60 * 60 * 1000

let registration: ServiceWorkerRegistration | undefined
let timer: ReturnType<typeof setInterval> | undefined
const sw = 'serviceWorker' in navigator && import.meta.env.PROD ? navigator.serviceWorker : null
const updating = ref(false)
const updates = updateReloader(
  { reload: () => announceThenReload(() => (updating.value = true), () => window.location.reload()), busy: () => pageBusy() },
  !!sw?.controller,
)

function onVisible() {
  if (document.visibilityState !== 'visible') return
  updates.back()
  if (navigator.onLine) registration?.update().catch(() => {})
}

async function register() {
  if (!sw) return
  sw.addEventListener('controllerchange', () => updates.taken())
  registration = await sw.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => undefined)
  timer = setInterval(() => document.visibilityState === 'visible' && navigator.onLine && registration?.update().catch(() => {}), HOUR)
}

const offline = ref(!navigator.onLine)
const setOnline = () => (offline.value = false)
const setOffline = () => (offline.value = true)

onMounted(() => {
  window.addEventListener('online', setOnline)
  window.addEventListener('offline', setOffline)
  document.addEventListener('visibilitychange', onVisible)
  // After the page has loaded, so the worker's downloads don't compete with the app's.
  if (document.readyState === 'complete') void register()
  else window.addEventListener('load', () => void register(), { once: true })
})
onBeforeUnmount(() => {
  window.removeEventListener('online', setOnline)
  window.removeEventListener('offline', setOffline)
  document.removeEventListener('visibilitychange', onVisible)
  if (timer) clearInterval(timer)
})
</script>

<template>
  <!-- Vuetify lays these out: the icon in its own column, then a bold title line
       and one line of text, so nothing wraps under the icon. -->
  <v-snackbar
    :model-value="offline"
    location="top"
    :timeout="-1"
    color="surface-variant"
    rounded="xl"
    role="status"
    title="You're offline"
    text="Cassandra will refresh when you're back."
  >
    <template #prepend><v-icon :icon="mdiWifiOff" size="28" /></template>
  </v-snackbar>
  <v-snackbar
    :model-value="updating"
    location="top"
    :timeout="-1"
    color="surface-variant"
    rounded="xl"
    role="status"
    title="Updating Cassandra…"
    text="A new version is ready. Back in a moment."
  >
    <template #prepend><v-progress-circular indeterminate size="24" width="3" /></template>
  </v-snackbar>
</template>
