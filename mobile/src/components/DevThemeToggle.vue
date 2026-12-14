<!-- Development only (npm run dev): a small button that steps the theme through
     System → Light → Dark without touching the computer's own setting. The choice
     is remembered in this browser. App.vue loads it only when import.meta.env.DEV,
     so it never reaches the real build. -->
<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useTheme } from 'vuetify'

const KEY = 'cassy-dev-theme'
const MODES = ['system', 'light', 'dark'] as const
type Mode = (typeof MODES)[number]
const ICON: Record<Mode, string> = {
  system: 'mdi-theme-light-dark',
  light: 'mdi-white-balance-sunny',
  dark: 'mdi-weather-night',
}

const theme = useTheme()
const mode = computed<Mode>(() => (theme.isSystem.value ? 'system' : (theme.name.value as Mode)))

function set(m: Mode) {
  theme.change(m)
  localStorage.setItem(KEY, m)
}
function next() {
  set(MODES[(MODES.indexOf(mode.value) + 1) % MODES.length] ?? 'system')
}

onMounted(() => {
  const saved = localStorage.getItem(KEY) as Mode | null
  if (saved && MODES.includes(saved)) theme.change(saved)
})
</script>

<template>
  <v-btn
    class="dev-theme"
    position="fixed"
    location="top end"
    size="small"
    variant="tonal"
    :prepend-icon="ICON[mode]"
    :aria-label="`Theme: ${mode}. Tap for the next one (development only).`"
    @click="next"
  >
    Dev · {{ mode }}
  </v-btn>
</template>

<style scoped>
.dev-theme {
  margin: 8px;
  z-index: 3000;
  text-transform: none;
}
</style>
