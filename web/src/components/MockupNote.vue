<!-- Mockups only: the yellow note at the top of a page built on sample data, with any
     view switches the mockup offers in its slot. Removed with the mockups. -->
<script setup lang="ts">
defineProps<{ text?: string }>()
</script>

<template>
  <v-sheet class="mock-note d-flex flex-wrap align-center ga-3 px-2 py-1 mb-4" border>
    <b>Mockup for approval:</b>
    <span>{{ text ?? 'sample data, made-up names; nothing is saved.' }}</span>
    <slot />
  </v-sheet>
</template>

<style scoped>
.mock-note {
  background: #fff8e1;
}
</style>
