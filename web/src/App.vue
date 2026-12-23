<!-- The page frame: menu bar, the mobile-app announcement, the page on white in the
     lavender page (max 1400 px wide, as the old wide pages), and the footer. -->
<script setup lang="ts">
import { ref, watch } from 'vue'
import MockActionDialog from '@/components/MockActionDialog.vue'
import MockSaveSnackbar from '@/components/MockSaveSnackbar.vue'
import SiteFooter from '@/components/SiteFooter.vue'
import SiteMenu from '@/components/SiteMenu.vue'

// The old site remembers a closed announcement in a cookie for a year; the mockup keeps it on this device.
const HIDE_KEY = 'cassandra.hideMobileBanner'
const showBanner = ref(localStorage.getItem(HIDE_KEY) !== '1')
watch(showBanner, (shown) => {
  if (!shown) localStorage.setItem(HIDE_KEY, '1')
})
</script>

<template>
  <v-app>
    <SiteMenu />
    <v-alert v-model="showBanner" color="announcement" density="compact" rounded="0" closable class="announcement text-center">
      <span class="moon" aria-hidden="true">&#9790;</span> Cassandra has a new mobile experience!
      <a href="/m/" class="banner-link">Try it on your phone &rarr;</a>
    </v-alert>
    <v-main>
      <v-sheet class="page mx-auto pa-6">
        <router-view />
      </v-sheet>
    </v-main>
    <SiteFooter />
    <MockActionDialog />
    <MockSaveSnackbar />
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
