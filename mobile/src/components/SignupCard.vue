<!-- A game open for sign-up. `compact` = the sideways strip at the end of the games feed.
     Tapping opens the game page on the full site, where sign-up happens today. -->
<script setup lang="ts">
import { computed } from 'vue'
import type { Signup } from '@/api/types'

const props = withDefaults(defineProps<{ signup: Signup; compact?: boolean }>(), { compact: false })

const DAY = 24 * 3600 * 1000
const startText = computed(() => {
  const g = props.signup
  if (g.swf) return 'Starts when full'
  if (!g.start_date) return 'Start date to be set'
  const d = new Date(g.start_date)
  const days = Math.round((d.getTime() - Date.now()) / DAY)
  const when = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })
  return days <= 1 ? `Starts ${when}` : `Starts in ${days} days · ${when}`
})

const seatsText = computed(() => {
  const { signed, max_players: max } = props.signup
  if (!max) return `${signed} signed up`
  const open = max - signed
  return open === 1 ? `${signed} of ${max} · 1 seat left` : `${signed} of ${max} · ${open} seats left`
})

// Seat dots: one per seat (up to 20), filled for players signed up.
const seats = computed(() => {
  const { signed, max_players: max } = props.signup
  const total = Math.min(max ?? signed, 20)
  return Array.from({ length: total }, (_, i) => i < signed)
})

const url = computed(() => `https://cassandrawerewolf.com/game/${props.signup.thread_id}`)
</script>

<template>
  <a :href="url" target="_blank" rel="noopener" class="signup glass" :class="{ compact }">
    <div class="top">
      <span class="eyebrow">{{ signup.complex || 'Game' }}</span>
      <v-chip v-if="signup.i_am_in" color="success" variant="tonal" prepend-icon="mdi-check">You're in</v-chip>
    </div>
    <div class="title display">{{ signup.title }}</div>
    <div class="mods muted">Moderated by {{ signup.moderators.join(' & ') }}</div>

    <div class="seats" aria-hidden="true">
      <span v-for="(filled, i) in seats" :key="i" class="seat" :class="{ filled }" />
    </div>
    <div class="foot">
      <span class="nums">{{ seatsText }}</span>
      <span class="muted">{{ startText }}</span>
    </div>
  </a>
</template>

<style scoped>
.signup {
  display: block;
  padding: 16px;
  border-radius: 24px;
  color: inherit;
  text-decoration: none;
  transition: transform 0.15s ease;
}
.signup:active {
  transform: scale(0.985);
}
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: 24px;
}
.title {
  margin-top: 6px;
  font-size: 1.15rem;
  font-weight: 600;
  line-height: 1.25;
}
.mods {
  margin-top: 2px;
  font-size: 0.85rem;
}
.seats {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin: 14px 0 8px;
}
.seat {
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 1.5px solid rgba(var(--v-theme-primary), 0.45);
}
.seat.filled {
  background: rgb(var(--v-theme-primary));
  border-color: transparent;
}
.foot {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 0.85rem;
}

.compact {
  width: 240px;
  flex: none;
  scroll-snap-align: start;
}
.compact .title {
  font-size: 1rem;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  min-height: 2.5em;
}
.compact .seat {
  width: 9px;
  height: 9px;
}
</style>
