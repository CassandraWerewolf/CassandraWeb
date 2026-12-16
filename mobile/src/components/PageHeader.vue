<!-- Slim brand bar that turns frosted once you scroll, then a large page title. -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import CassyAvatar from './CassyAvatar.vue'
import { settingsOpen } from '@/lib/settings'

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

const scrolled = ref(false)
const onScroll = () => (scrolled.value = window.scrollY > 8)
onMounted(() => window.addEventListener('scroll', onScroll, { passive: true }))
onBeforeUnmount(() => window.removeEventListener('scroll', onScroll))
</script>

<template>
  <header class="bar" :class="{ scrolled }">
    <div class="brand display">
      <CassyAvatar />
      Cassandra
    </div>
    <slot name="actions" />
    <!-- Settings (theme, times, log out): the drawer in App.vue. -->
    <v-btn
      class="menu"
      icon="mdi-menu"
      variant="text"
      aria-label="Settings"
      @click="settingsOpen = true"
    />
  </header>
  <div class="heading">
    <slot name="eyebrow">
      <div v-if="eyebrow" class="eyebrow">{{ eyebrow }}</div>
    </slot>
    <!-- title-action: a control at the right end of the title's line (Sign-ups' filters),
         centred on the title. Pages without one keep the plain title. -->
    <div v-if="$slots['title-action']" class="title-row" :class="{ compact }">
      <h1 class="display" :class="{ compact }">{{ title }}</h1>
      <slot name="title-action" />
    </div>
    <h1 v-else class="display" :class="{ compact }">{{ title }}</h1>
    <p v-if="subtitle" class="muted">{{ subtitle }}</p>
  </div>
</template>

<style scoped>
.bar {
  position: sticky;
  top: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: calc(52px + env(safe-area-inset-top));
  padding: env(safe-area-inset-top) 16px 0;
  margin: 0 -16px;
  transition: background 0.25s, backdrop-filter 0.25s, border-color 0.25s;
  border-bottom: 1px solid transparent;
}
.bar.scrolled {
  background: rgba(var(--v-theme-background), 0.72);
  backdrop-filter: blur(18px) saturate(160%);
  border-bottom-color: rgba(var(--v-theme-on-surface), 0.06);
}
.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  font-size: 1.3rem;
  font-weight: 650;
}
.menu {
  margin-right: -8px;
}
.heading {
  padding: 12px 2px 18px;
}
.title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  /* The h1's own bottom margin (0.67em) moves here, so the control centres on the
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
