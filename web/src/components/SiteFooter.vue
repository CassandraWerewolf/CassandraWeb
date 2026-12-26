<!-- The footer: link sections (Cassandra is always shown; Stats and More can be hidden
     under "Customize" on the front page), then the "Powered by BGG" logo and credit that
     BGG's XML API terms ask for on every public page that shows its data. The link
     lists are plain <ul> links: a Vuetify v-list would draw menu rows, not the classic
     link list. -->
<script setup lang="ts">
import { computed } from 'vue'
import DiscordBadge from '@/components/DiscordBadge.vue'
import { FOOTER_SECTIONS } from '@/lib/footerLinks'
import { useFooterStore } from '@/stores/footer'
import { useUserStore } from '@/stores/user'

const footer = useFooterStore()

/**
 * Whether a footer link is one of this app's own pages, which the router opens without
 * reloading. Old addresses (ending in .php or .html, or in "/" like /admin/) and other
 * sites stay plain links until their pages are built.
 */
const isPage = (href: string) => href.startsWith('/') && !/\.(php|html)$|\/$/.test(href.split('?')[0]!)
const user = useUserStore()

const sections = computed(() =>
  FOOTER_SECTIONS.filter((s) => !s.optional || footer.isShown(s.id)).map((s) => ({
    ...s,
    links: s.links.filter((l) => (!l.adminOnly || user.isAdmin) && (!l.loggedInOnly || user.loggedIn) && (!l.loggedOutOnly || !user.loggedIn)),
  })),
)
</script>

<template>
  <v-footer color="background" class="d-block py-4">
    <v-row class="footer-links mx-auto" density="compact" justify="center">
      <v-col v-for="s in sections" :key="s.id" cols="12" sm="4">
        <h3 class="mb-1">{{ s.title }}</h3>
        <ul>
          <li v-for="l in s.links" :key="l.href">
            <a v-if="l.badge" :href="l.href" target="_blank" rel="noopener"><DiscordBadge /></a>
            <template v-else>
              <router-link v-if="isPage(l.href)" :to="l.href">{{ l.title }}</router-link><a v-else :href="l.href">{{ l.title }}</a>{{ l.after }}
              <template v-if="l.also">(<a :href="l.also.href">{{ l.also.title }}</a>)</template>
            </template>
          </li>
        </ul>
      </v-col>
    </v-row>

    <div class="bgg-credit text-center mt-4">
      <a href="https://boardgamegeek.com" class="d-inline-block" title="BoardGameGeek">
        <v-img src="/images/powered-by-bgg.png" alt="Powered by BGG" width="154" :aspect-ratio="900 / 264" />
      </a>
      <div>Game and player data from BoardGameGeek.</div>
    </div>
  </v-footer>
</template>

<style scoped>
.footer-links {
  max-width: 720px;
}
ul {
  list-style: none;
  padding: 0;
  margin: 0;
}
</style>
