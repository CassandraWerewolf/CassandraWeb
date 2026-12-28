<!-- Settings, from the ☰ in the page header: comes in from the right, full height.
     Swipe it right, tap outside it or tap ✕ to close (useSheetSwipe). Theme, how times
     are shown (BGG time or the phone's, 12- or 24-hour), and Log out. No full site row:
     the pill's 🌐 already opens it (Todd, 2026-12-26).
     Choices take effect at once and are kept on this device (lib/settings.ts).
     Notifications opens its own screen (views/NotificationsView.vue). The build's
     version sits under Log out, for problem reports (vite.config.ts appVersion). -->
<script setup lang="ts">
import { mdiBellOutline, mdiChevronRight, mdiShieldAlertOutline, mdiClockDigital, mdiClockOutline, mdiClose, mdiEarth, mdiLogout, mdiMapMarkerOutline, mdiThemeLightDark, mdiWeatherNight, mdiWhiteBalanceSunny } from '@mdi/js'
import { computed, ref } from 'vue'
import { useTheme } from 'vuetify'
import { saveTheme, settingsOpen, type ThemeMode } from '@/lib/settings'
import { showSite } from '@/lib/siteFrame'
import { displayZone, hourCycle } from '@/lib/time'
import { BGG_TZ } from '@/lib/signups'
import { useNow } from '@/composables/useNow'
import { useSheetSwipe } from '@/composables/useSheetSwipe'
import { usePushStore } from '@/stores/push'
import { useSessionStore } from '@/stores/session'
import { useRouter } from 'vue-router'

/** The build's short commit and date, e.g. "7e924e2 · Dec 26" (tests: "dev"). */
const version = import.meta.env.VITE_APP_VERSION ?? 'dev'
const session = useSessionStore()
const push = usePushStore()
const router = useRouter()
const theme = useTheme()
const now = useNow()
// Swipe right anywhere on the drawer to close it (Vuetify's own swipe is turned off).
const swipe = useSheetSwipe(() => (settingsOpen.value = false), {
  direction: 'right',
})

const themeMode = computed<ThemeMode>({
  get: () => (theme.isSystem.value ? 'system' : (theme.name.value as ThemeMode)),
  set: (m) => {
    theme.change(m)
    saveTheme(m)
  },
})
const THEMES = [
  { value: 'light', title: 'Light', icon: mdiWhiteBalanceSunny },
  { value: 'system', title: 'Same as phone', icon: mdiThemeLightDark },
  { value: 'dark', title: 'Dark', icon: mdiWeatherNight },
] as const

// Example times use the current minute, so each choice shows what you'd get.
function clock(zone: string | undefined, cycle: 'h12' | 'h23' | undefined) {
  return new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
    timeZone: zone,
    hourCycle: cycle,
    timeZoneName: 'short',
  }).format(now.value)
}
const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone
const cycleNow = computed(() => (hourCycle.value === 'auto' ? undefined : hourCycle.value))

const zoneMode = computed({
  get: () => (displayZone.value === BGG_TZ ? 'bgg' : 'local'),
  set: (v: string) => (displayZone.value = v === 'bgg' ? BGG_TZ : undefined),
})
const clockMode = computed({
  get: () => (hourCycle.value === 'h23' ? 'h23' : 'h12'),
  set: (v: 'h12' | 'h23') => (hourCycle.value = v),
})

const leaving = ref(false)
async function logOut() {
  leaving.value = true
  await push.forgetThisPhone().catch(() => {}) // this phone stops getting notifications first
  await session.logout() // reloads the app on the login screen
}

// "Ask at login" (step 7.3): the password you logged in with was found in a data
// breach or is a very common one. Changing it is the site's page, in the app's frame.
function changePassword() {
  settingsOpen.value = false
  void showSite(router, '/password')
}

function openNotifications() {
  settingsOpen.value = false
  router.push({ name: 'notifications' })
}
</script>

<template>
  <v-navigation-drawer
    v-model="settingsOpen"
    location="end"
    temporary
    touchless
    width="380"
    :style="swipe.style.value"
    class="settings"
    aria-label="Settings"
  >
    <!-- v-touch can't go on the drawer itself: it renders two root elements (drawer
        and scrim), and Vue applies directives only to single-root components. -->
    <div v-touch="swipe.handlers" class="panel">
      <header class="top">
        <h2 class="display">Settings</h2>
        <v-btn :icon="mdiClose" variant="text" aria-label="Close settings" @click="settingsOpen = false" />
      </header>

      <div class="who">
        <v-avatar
          size="44"
          :image="session.me?.avatar ?? undefined"
          :text="session.me?.avatar ? undefined : session.me?.name.charAt(0).toUpperCase()"
          :color="session.me?.avatar ? undefined : 'primary'"
          :variant="session.me?.avatar ? 'flat' : 'tonal'"
          class="initial"
          aria-hidden="true"
        />
        <div>
          <div class="eyebrow">Logged in as</div>
          <div class="name display">{{ session.me?.name }}</div>
        </div>
      </div>

      <v-alert
        v-if="session.me?.passwordBreached"
        class="breach"
        type="warning"
        variant="tonal"
        density="compact"
        rounded="lg"
        :icon="mdiShieldAlertOutline"
      >
        The password you logged in with has appeared in a data breach elsewhere or is a very common one.
        <v-btn class="change" color="warning" variant="flat" size="small" rounded="pill" @click="changePassword">
          Change it
        </v-btn>
      </v-alert>

      <div class="eyebrow section">Theme</div>
      <v-radio-group v-model="themeMode" hide-details class="group">
        <v-list-item
          v-for="t in THEMES"
          :key="t.value"
          :prepend-icon="t.icon"
          :title="t.title"
          class="row"
          @click="themeMode = t.value"
        >
          <template #append><v-radio :value="t.value" :aria-label="t.title" /></template>
        </v-list-item>
      </v-radio-group>

      <div class="eyebrow section">Show times in</div>
      <v-radio-group v-model="zoneMode" hide-details class="group">
        <v-list-item
          :prepend-icon="mdiEarth"
          title="BGG time"
          :subtitle="`Central · now ${clock(BGG_TZ, cycleNow)}`"
          class="row"
          @click="zoneMode = 'bgg'"
        >
          <template #append><v-radio value="bgg" aria-label="BGG time" /></template>
        </v-list-item>
        <v-list-item
          :prepend-icon="mdiMapMarkerOutline"
          title="My time"
          :subtitle="`${localZone.replace(/_/g, ' ')} · now ${clock(undefined, cycleNow)}`"
          class="row"
          @click="zoneMode = 'local'"
        >
          <template #append><v-radio value="local" aria-label="My time" /></template>
        </v-list-item>
      </v-radio-group>

      <div class="eyebrow section">Clock</div>
      <v-radio-group v-model="clockMode" hide-details class="group">
        <v-list-item
          :prepend-icon="mdiClockOutline"
          title="12-hour"
          :subtitle="clock(displayZone, 'h12')"
          class="row"
          @click="clockMode = 'h12'"
        >
          <template #append><v-radio value="h12" aria-label="12-hour" /></template>
        </v-list-item>
        <v-list-item
          :prepend-icon="mdiClockDigital"
          title="24-hour"
          :subtitle="clock(displayZone, 'h23')"
          class="row"
          @click="clockMode = 'h23'"
        >
          <template #append><v-radio value="h23" aria-label="24-hour" /></template>
        </v-list-item>
      </v-radio-group>

      <v-list-item
        class="row link"
        :prepend-icon="mdiBellOutline"
        title="Notifications"
        :subtitle="push.support === 'home-screen' ? 'Only in the Home Screen app' : push.thisId ? 'On for this phone' : 'Off for this phone'"
        @click="openNotifications"
      >
        <template #append><v-icon :icon="mdiChevronRight" size="20" class="end" /></template>
      </v-list-item>

      <div class="out">
        <v-btn
          block
          size="large"
          rounded="pill"
          variant="tonal"
          color="danger"
          :prepend-icon="mdiLogout"
          :loading="leaving"
          @click="logOut"
        >
          Log out
        </v-btn>
        <p class="version">Version {{ version }}</p>
      </div>
    </div>
  </v-navigation-drawer>
</template>

<style scoped>
/* Above the bottom tab pill (AppNav, z-index 1010), scrim included, as Instagram's
   settings cover its tab bar. Vuetify gives the scrim this component's scope too. */
.settings {
  z-index: 1102 !important;
  max-width: 88vw;
  background: rgb(var(--v-theme-background));
  border: none;
}
.v-navigation-drawer__scrim {
  z-index: 1101 !important;
}
.panel {
  display: flex;
  flex-direction: column;
  min-height: 100%;
  padding: env(safe-area-inset-top) 16px 0;
}
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 52px;
  margin-right: -8px;
}
h2 {
  font-size: 1.5rem;
  font-weight: 600;
}
.who {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: 10px 2px 8px;
}
.initial {
  font-weight: 700;
  font-size: 1.1rem;
}
.name {
  font-size: 1.2rem;
  font-weight: 600;
}
.section {
  margin: 22px 4px 8px;
}
.breach {
  margin: 6px 0 4px;
  font-size: 0.85rem;
}
.change {
  display: flex;
  margin-top: 8px;
}
/* Each group is one card of rows, like the app's other cards. */
.group {
  border-radius: 18px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  overflow: hidden;
}
.group :deep(.v-selection-control-group) {
  gap: 0;
}
.row {
  min-height: 56px;
  padding: 6px 8px 6px 14px;
}
.row :deep(.v-list-item__spacer) {
  width: 14px !important;
}
.row :deep(.v-list-item-subtitle) {
  opacity: 0.65;
  font-size: 0.8rem;
}
.group .row + .row {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.07);
}
.link {
  margin-top: 22px;
}
.link + .link {
  margin-top: 10px;
}
.link {
  border-radius: 18px;
  background: rgba(var(--v-theme-on-surface), 0.06);
}
.link .end {
  opacity: 0.5;
  margin-right: 6px;
}
.out {
  /* Log out sits at the bottom, below the rest however tall the screen. */
  margin-top: auto;
  padding: 28px 0 calc(16px + env(safe-area-inset-bottom));
}
.version {
  margin-top: 14px;
  text-align: center;
  font-size: 0.75rem;
  opacity: 0.5;
}
</style>
