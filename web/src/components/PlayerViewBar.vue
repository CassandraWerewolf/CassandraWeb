<!-- Mockup only: see a player's pages as the player themself or as someone else. The
     choice lives in the address (?as=), so a view can be shared. -->
<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { MOCK_PLAYERS } from '@/lib/player'

const props = defineProps<{ name: string; own: boolean }>()
const route = useRoute()
const router = useRouter()

const view = computed({
  get: () => (props.own ? 'self' : 'other'),
  set: (v: string) => router.replace({ query: { ...route.query, as: v } }),
})
</script>

<template>
  <v-sheet class="mock-bar d-flex flex-wrap align-center ga-3 px-2 py-1 mb-4" border>
    <b>Mockup view:</b>
    <span>Seen by</span>
    <v-btn-toggle v-model="view" mandatory density="compact" divided border>
      <v-btn value="self" size="small">{{ props.name }}</v-btn>
      <v-btn value="other" size="small">Another player</v-btn>
    </v-btn-toggle>
    <span>Players in this mockup:</span>
    <template v-for="(p, i) in MOCK_PLAYERS" :key="p">
      <template v-if="i"> · </template>
      <router-link :to="`/player/${encodeURIComponent(p)}`">{{ p }}</router-link>
    </template>
  </v-sheet>
</template>

<style scoped>
.mock-bar {
  background: #fff8e1;
}
</style>
