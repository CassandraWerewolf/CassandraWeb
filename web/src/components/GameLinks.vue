<!-- The links between a game's pages (game page, tally, vote log), keeping the mockup
     view (?as=, ?status=) as you go. -->
<script setup lang="ts">
import { useRoute } from 'vue-router'

const props = defineProps<{ thread: string; title: string }>()
const route = useRoute()

function to(path: string, extra: Record<string, string> = {}) {
  const query: Record<string, string> = { ...extra }
  for (const key of ['as', 'status']) if (typeof route.query[key] === 'string') query[key] = route.query[key] as string
  return { path: `/game/${props.thread}${path}`, query }
}
</script>

<template>
  <div class="mb-3">
    <router-link :to="to('')">{{ props.title }}</router-link> :
    <router-link :to="to('/tally')">Vote Tally</router-link> :
    <router-link :to="to('/tally', { by: 'voter' })">Inverted Tally</router-link> :
    <router-link :to="to('/votes')">Vote Log</router-link>
  </div>
</template>
