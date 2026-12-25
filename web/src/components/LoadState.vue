<!-- What a page shows while its data loads, or when it couldn't load: a thin progress
     bar, or the server's message (an ApiError's, already in player-facing words).
     Shows nothing once there is data. Used by the list pages (step 7.1). -->
<script setup lang="ts">
defineProps<{
  /** The data is there (nothing to show). */
  ready: boolean
  /** The last load's error, if it failed. */
  error: Error | null
}>()
</script>

<template>
  <template v-if="!ready">
    <v-alert v-if="error" type="error" density="compact" class="mb-4">{{ error.message }}</v-alert>
    <v-progress-linear v-else indeterminate color="primary" class="mb-4" />
  </template>
</template>
