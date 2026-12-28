<!-- The links between a game's pages: the game page, the tally both ways, the vote log, VoteViewer. -->
<script setup lang="ts">
const props = defineProps<{ thread: number | string; title: string }>()
</script>

<template>
  <div class="mb-3">
    <router-link :to="`/game/${props.thread}`">{{ props.title }}</router-link> :
    <router-link :to="`/game/${props.thread}/tally`">Vote Tally</router-link> :
    <router-link :to="{ path: `/game/${props.thread}/tally`, query: { by: 'voter' } }">Inverted Tally</router-link> :
    <router-link :to="`/game/${props.thread}/votes`">Vote Log</router-link> :
    <router-link :to="`/game/${props.thread}/voteviewer`">VoteViewer</router-link>
  </div>
</template>
