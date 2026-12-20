<!-- Ring that fills as dusk approaches (over the last 24h), with a sun or moon in the middle. -->
<script setup lang="ts">
import { mdiWeatherNight, mdiWeatherSunny } from '@mdi/js'
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    /** 0 = dusk a day or more away, 1 = dusk now. */
    progress: number
    phase?: 'day' | 'night'
    tone?: 'calm' | 'soon' | 'danger'
    size?: number
  }>(),
  { phase: 'day', tone: 'calm', size: 56 },
)

const R = 22
const C = 2 * Math.PI * R
const dash = computed(() => `${C * props.progress} ${C}`)
const TONE_COLORS = {
  danger: 'rgb(var(--v-theme-danger))',
  soon: 'rgb(var(--v-theme-warning))',
  calm: 'rgb(var(--v-theme-primary))',
} as const
const color = computed(() => TONE_COLORS[props.tone])
</script>

<template>
  <div class="ring" :style="{ width: `${size}px`, height: `${size}px` }">
    <svg viewBox="0 0 50 50" aria-hidden="true">
      <circle cx="25" cy="25" :r="R" class="track" />
      <circle cx="25" cy="25" :r="R" class="fill" :stroke="color" :stroke-dasharray="dash" />
    </svg>
    <v-icon
      :icon="phase === 'night' ? mdiWeatherNight : mdiWeatherSunny"
      :size="size * 0.4"
      :color="tone === 'calm' ? undefined : tone === 'danger' ? 'danger' : 'warning'"
    />
  </div>
</template>

<style scoped>
.ring {
  position: relative;
  display: grid;
  place-items: center;
  flex: none;
}
svg {
  position: absolute;
  inset: 0;
  transform: rotate(-90deg);
}
circle {
  fill: none;
  stroke-width: 3.5;
  stroke-linecap: round;
}
.track {
  stroke: rgba(var(--v-theme-on-surface), 0.1);
}
.fill {
  transition: stroke-dasharray 1s linear;
}
</style>
