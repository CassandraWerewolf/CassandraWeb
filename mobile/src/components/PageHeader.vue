<!-- A page's large title. The Cassandra bar above it is AppBar.vue, shared by the tabs. -->
<script setup lang="ts">
withDefaults(
  defineProps<{
    eyebrow?: string
    title: string
    subtitle?: string
    /** Smaller title, for a sentence-style headline rather than a one-word page name. */
    compact?: boolean
  }>(),
  { eyebrow: '', subtitle: '', compact: false },
)
</script>

<template>
  <div class="heading">
    <slot name="eyebrow">
      <div v-if="eyebrow" class="eyebrow">{{ eyebrow }}</div>
    </slot>
    <!-- title-action: a control at the right end of the title's line (Sign-ups' filters),
         centered on the title. Pages without one keep the plain title. -->
    <div v-if="$slots['title-action']" class="title-row" :class="{ compact }">
      <h1 class="display" :class="{ compact }">{{ title }}</h1>
      <slot name="title-action" />
    </div>
    <h1 v-else class="display" :class="{ compact }">{{ title }}</h1>
    <p v-if="subtitle" class="muted">{{ subtitle }}</p>
  </div>
</template>

<style scoped>
.heading {
  padding: 12px 2px 18px;
}
.title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  /* The h1's own bottom margin (0.67em) moves here, so the control centers on the
     title and the space below it stays as on the other pages. */
  margin-bottom: calc(2.1rem * 0.67);
}
.title-row.compact {
  margin-bottom: calc(1.55rem * 0.67);
}
.title-row h1 {
  margin-bottom: 0;
}
h1 {
  font-size: 2.1rem;
  font-weight: 600;
  line-height: 1.1;
  margin-top: 2px;
}
h1.compact {
  font-size: 1.55rem;
  line-height: 1.2;
  margin-top: 4px;
}
p {
  margin-top: 6px;
  font-size: 0.95rem;
}
</style>
