<!-- Mockup only: pick who is looking at the game page, and show a finished game as if it
     were still running or in sign-up. Both live in the address (?as=, ?status=), so a view
     can be shared. -->
<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { VIEWERS } from '@/lib/gameViewer'

const props = defineProps<{ seat: string | null; realStatus: string }>()
const route = useRoute()
const router = useRouter()

function setQuery(key: string, value: string | null) {
  const query = { ...route.query }
  if (value === null) delete query[key]
  else query[key] = value
  router.replace({ query })
}

const as = computed({
  get: () => (route.query.as as string) || 'player',
  set: (v: string) => setQuery('as', v === 'player' ? null : v),
})
const status = computed({
  get: () => (route.query.status === 'progress' || route.query.status === 'signup' ? route.query.status : 'real'),
  set: (v: string) => setQuery('status', v === 'real' ? null : v),
})
</script>

<template>
  <v-sheet class="mock-bar d-flex flex-wrap align-center ga-3 px-2 py-1 mb-4" border>
    <b>Mockup view:</b>
    <span>Seen by</span>
    <v-btn-toggle v-model="as" mandatory density="compact" divided border>
      <v-btn v-for="v in VIEWERS" :key="v.value" :value="v.value" size="small">{{ v.title }}</v-btn>
    </v-btn-toggle>
    <span>as if</span>
    <v-btn-toggle v-model="status" mandatory density="compact" divided border>
      <v-btn value="real" size="small">{{ props.realStatus }}</v-btn>
      <v-btn value="progress" size="small">In Progress</v-btn>
      <v-btn value="signup" size="small">Sign-up</v-btn>
    </v-btn-toggle>
    <span v-if="props.seat">(the player holds {{ props.seat }}'s seat)</span>
  </v-sheet>
</template>

<style scoped>
.mock-bar {
  background: #fff8e1;
}
</style>
