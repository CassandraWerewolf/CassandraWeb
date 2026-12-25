<!-- The page frame: menu bar, the mobile-app announcement, the page on white in the
     lavender page (max 1400 px wide, as the old wide pages), and the footer. The page
     goes through PageGate (Login Required / Access Denied); the login dialog is here once. -->
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import LoginDialog from '@/components/LoginDialog.vue'
import MockActionDialog from '@/components/MockActionDialog.vue'
import MockSaveSnackbar from '@/components/MockSaveSnackbar.vue'
import PageGate from '@/components/PageGate.vue'
import SiteFooter from '@/components/SiteFooter.vue'
import SiteMenu from '@/components/SiteMenu.vue'
import { inAppFrame } from '@/lib/appFrame'
import { useLiveStore } from '@/stores/live'
import { usePrefsStore } from '@/stores/prefs'
import { useUserStore } from '@/stores/user'

// The old site remembers a closed announcement in a cookie for a year; the mockup keeps it on this device.
const HIDE_KEY = 'cassandra.hideMobileBanner'
// Inside the mobile app's frame the banner would point people at the app they're already in.
const showBanner = ref(!inAppFrame() && localStorage.getItem(HIDE_KEY) !== '1')
watch(showBanner, (shown) => {
  if (!shown && !inAppFrame()) localStorage.setItem(HIDE_KEY, '1')
})

// The login's messages: blocked, the login ended, logging out failed.
const user = useUserStore()
const noticeShown = computed({
  get: () => user.notice !== null,
  set: (shown) => {
    if (!shown) user.notice = null
  },
})

// "Ask at login" (step 7.3): your password was found in a breach or is very common.
// Closing the bar hides it for this visit; it goes for good once the password changes.
const route = useRoute()
const breachClosed = ref(false)
const showBreach = computed({
  get: () => user.passwordBreached && !breachClosed.value && route.path !== '/password',
  set: (shown) => {
    if (!shown) breachClosed.value = true
  },
})

// One live stream per tab: game changes refresh what's on screen (stores/live.ts).
void useLiveStore().start()

// Your saved choices follow your login from the start, so any page opened later
// shows your account's choices at once (stores/prefs.ts).
usePrefsStore()
</script>

<template>
  <v-app>
    <SiteMenu />
    <v-alert v-model="showBanner" color="announcement" density="compact" rounded="0" closable class="announcement text-center">
      <span class="moon" aria-hidden="true">&#9790;</span> Cassandra has a new mobile experience!
      <a href="/m/" class="banner-link">Try it on your phone &rarr;</a>
    </v-alert>
    <v-alert v-model="showBreach" type="warning" density="compact" rounded="0" closable class="breach text-center">
      The password you logged in with has appeared in a data breach elsewhere or is a very common one.
      <router-link to="/password">Please change it</router-link>.
    </v-alert>
    <v-main>
      <v-sheet class="page mx-auto pa-6">
        <PageGate />
      </v-sheet>
    </v-main>
    <SiteFooter />
    <MockActionDialog />
    <MockSaveSnackbar />
    <LoginDialog />
    <v-snackbar v-model="noticeShown" timeout="8000">{{ user.notice }}</v-snackbar>
  </v-app>
</template>

<style scoped>
.page {
  max-width: 1400px;
  min-height: 300px;
}
/* The old .announcement bar (werewolf/assets/css): 15 px text, a lavender line below. */
.announcement {
  font-size: 15px;
  line-height: 1.4;
  padding: 8px 16px;
  border-bottom: 2px solid #c9b8ff;
  /* Vuetify's v-alert has flex: 1 1, so in v-app's full-height column it would grow
     to share the empty space with the page. */
  flex: 0 0 auto;
}
/* The breach notice: the same height rules as the announcement. */
.breach {
  font-size: 15px;
  flex: 0 0 auto;
}
.moon {
  color: #ffd77a;
}
.banner-link,
.banner-link:visited {
  color: #ffd77a;
  font-weight: bold;
  margin-left: 6px;
}
</style>
