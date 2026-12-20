<!-- A game open for sign-up. `compact` = the sideways strip at the end of the games feed.
     Tapping opens the game page on the full site, where sign-up happens today. -->
<script setup lang="ts">
import { mdiAccountMultipleCheckOutline, mdiCheck, mdiWeatherNight, mdiWeatherSunsetDown, mdiWeatherSunsetUp, mdiWhiteBalanceSunny } from '@mdi/js'
import { computed } from 'vue'
import type { Signup } from '@/api/types'
import { BGG_TZ, COMPLEXITY } from '@/lib/signups'
import { formatClockZone } from '@/lib/time'

const props = withDefaults(defineProps<{ signup: Signup; compact?: boolean }>(), { compact: false })

const DAY = 24 * 3600 * 1000
const startText = computed(() => {
  const g = props.signup
  if (!g.start_date) return 'Start date to be set'
  const d = new Date(g.start_date)
  const days = Math.round((d.getTime() - Date.now()) / DAY)
  // The year only when it isn't this year (a few games carry dates from 1999).
  const year = (x: Date) => x.toLocaleDateString('en-US', { timeZone: BGG_TZ, year: 'numeric' })
  const otherYear = year(d) !== year(new Date())
  const when = d.toLocaleDateString(undefined, {
    timeZone: BGG_TZ, weekday: 'short', month: 'short', day: 'numeric', ...(otherYear ? { year: 'numeric' } : {}),
  })
  if (days < 0) return `Was to start ${when}`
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

const complexity = computed(() => COMPLEXITY[props.signup.complex] ?? null)

// Dusk and dawn in the time zone and clock chosen in Settings, with the zone named
// ("6:00 PM CST"); Fast games show how long a day and night last. The start date above
// stays a BGG calendar day: it is a day the moderator picked, stored as midnight Central,
// and in a zone west of Central it would show as the day before.
const clock = (iso: string | null) => (iso ? formatClockZone(iso) : null)
const length = (minutes: number | null) => {
  if (minutes === null) return null
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`
}
const phases = computed(() => {
  const g = props.signup
  return g.deadline_speed === 'Fast'
    ? [
        { icon: mdiWhiteBalanceSunny, label: 'Days', value: length(g.day_minutes) },
        { icon: mdiWeatherNight, label: 'Nights', value: length(g.night_minutes) },
      ]
    : [
        { icon: mdiWeatherSunsetDown, label: 'Dusk', value: clock(g.dusk) },
        { icon: mdiWeatherSunsetUp, label: 'Dawn', value: clock(g.dawn) },
      ]
})

const url = computed(() => `https://cassandrawerewolf.com/game/${props.signup.thread_id}`)
</script>

<template>
  <v-card :href="url" target="_blank" rel="noopener" class="signup glass" :class="{ compact }">
    <div class="top">
      <span class="level">
        <v-icon v-if="complexity" :icon="complexity.icon" :color="complexity.color" size="18" />
        <span class="eyebrow">{{ signup.complex || 'Game' }}</span>
      </span>
      <v-chip v-if="signup.i_am_in" color="success" variant="tonal" :prepend-icon="mdiCheck">You're in</v-chip>
    </div>
    <div class="title display">{{ signup.title }}</div>
    <div class="mods muted">Moderated by {{ signup.moderators.join(' & ') }}</div>

    <div class="seats" aria-hidden="true">
      <span v-for="(filled, i) in seats" :key="i" class="seat" :class="{ filled }" />
    </div>
    <div class="foot">
      <span class="nums">{{ seatsText }}</span>
      <div class="phases">
        <template v-for="p in phases" :key="p.label">
          <span v-if="p.value" class="phase muted">
            <v-icon :icon="p.icon" size="15" />
            {{ p.label }} {{ p.value }}
          </span>
        </template>
      </div>
      <v-chip
        v-if="signup.swf"
        class="swf"
        size="small"
        color="primary"
        variant="tonal"
        :prepend-icon="mdiAccountMultipleCheckOutline"
      >
        Starts when full
      </v-chip>
      <span v-else class="muted">{{ startText }}</span>
    </div>
  </v-card>
</template>

<style scoped>
.signup {
  padding: 16px;
  border-radius: 24px;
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
.level {
  display: inline-flex;
  align-items: center;
  gap: 6px;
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
  align-items: flex-start;
  gap: 4px;
  font-size: 0.85rem;
}
.phases {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 12px;
}
.phase {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  white-space: nowrap;
}
.swf {
  margin-top: 2px;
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
