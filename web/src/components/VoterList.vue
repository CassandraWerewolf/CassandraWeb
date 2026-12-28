<!-- A tally cell's votes: "name(n)", n being the vote's place in the day's order, struck
     through when taken back, with "*" for a nightfall vote, as the old tally showed them. -->
<script setup lang="ts">
import type { TallyVote } from 'cassy-shared/api'

defineProps<{ votes: Pick<TallyVote, 'name' | 'voteNumber' | 'unvoted' | 'nightfall'>[] }>()
</script>

<template>
  <template v-for="(v, i) in votes" :key="i">
    <template v-if="i">, </template>
    <component :is="v.unvoted ? 's' : 'span'" :title="v.unvoted ? 'Taken back' : undefined">
      {{ v.name }}<template v-if="v.nightfall">*</template>({{ v.voteNumber }})
    </component>
  </template>
</template>
