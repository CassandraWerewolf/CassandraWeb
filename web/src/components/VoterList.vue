<!-- A tally cell's votes: "name(n)", n being the vote's place in the day's order, struck
     through when taken back, with "*" for a nightfall vote, as the old tally showed them. -->
<script setup lang="ts">
defineProps<{ votes: { name: string; post: number | null; withdrawn: boolean; nightfall: boolean }[] }>()
</script>

<template>
  <template v-for="(v, i) in votes" :key="i">
    <template v-if="i">, </template>
    <component :is="v.withdrawn ? 's' : 'span'" :title="v.withdrawn ? 'Taken back' : undefined">
      {{ v.name }}<template v-if="v.nightfall">*</template><template v-if="v.post !== null">({{ v.post }})</template>
    </component>
  </template>
</template>
