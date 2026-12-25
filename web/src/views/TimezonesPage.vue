<!-- The time zone chart (/timezones; the old timezones.php): a column for each zone that
     has players in it (BGG time always), with the zone's standard and daylight time and
     the players there; the row in use now (standard or daylight, by BGG's clock) and the
     BGG column stand out, and your own name is bold. The old page let you click a time to
     see another moment; here "Times at" picks it (BGG time), and "Now" goes back. Like the
     old chart, zones are whole-hour offsets with a separate daylight row, not each
     country's own rules. Players set their zone in their profile. Login required. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { timezonesQuery } from 'cassy-shared/queries'
import { computed, ref, watchEffect } from 'vue'
import LoadState from '@/components/LoadState.vue'
import { playerUrl } from '@/lib/game'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
watchEffect(() => (document.title = 'Time Zone Chart'))
const chart = useQuery(timezonesQuery)

/** BGG's own zone (US Central), which the "Times at" box is in. */
const BGG_TZ = 'America/Chicago'
/** The chosen moment as a datetime-local value in BGG time; empty means now. */
const at = ref('')

/** Minutes a zone's clock is ahead of UTC at a moment (negative west of Greenwich). */
function offsetMinutes(ms: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
    .formatToParts(new Date(ms))
    .reduce<Record<string, number>>((o, p) => (p.type === 'literal' ? o : { ...o, [p.type]: Number(p.value) }), {})
  const wall = Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!)
  return Math.round((wall - Math.floor(ms / 60_000) * 60_000) / 60_000)
}

/** The moment shown, in milliseconds since 1970: the "Times at" value read as BGG time, or now. */
const instant = computed(() => {
  if (!at.value) return Date.now()
  const [d, t] = at.value.split('T')
  const [y, m, day] = d!.split('-').map(Number)
  const [h, mi] = t!.split(':').map(Number)
  const guess = Date.UTC(y!, m! - 1, day!, h!, mi!)
  return guess - offsetMinutes(guess - offsetMinutes(guess, BGG_TZ) * 60_000, BGG_TZ) * 60_000
})
/** Daylight time is in use when BGG's clock is on daylight time (as the old page asked the server's clock). */
const daylight = computed(() => offsetMinutes(instant.value, BGG_TZ) !== -360)

/** The zones that have someone in them, plus BGG time, west to east. */
const zones = computed(() => {
  const data = chart.data.value
  if (!data) return []
  return data.zones
    .filter((z) => z.zone === 'S' || data.people.some((p) => p.zone === z.zone))
    .map((z) => ({ ...z, people: data.people.filter((p) => p.zone === z.zone).sort((a, b) => a.name.localeCompare(b.name)) }))
})

/** "Thursday" and "6:00 PM" at a fixed offset from GMT (whole hours, as the old chart). */
function at_(gmt: number) {
  const t = new Date(instant.value + gmt * 3_600_000)
  return {
    day: t.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' }),
    time: t.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }),
  }
}
</script>

<template>
  <div class="d-flex flex-wrap align-center ga-6 mb-3">
    <h1>Time Zone Chart</h1>
    <div class="d-flex align-center ga-2">
      <v-text-field v-model="at" type="datetime-local" label="Times at (BGG time)" density="compact" hide-details style="width: 230px" />
      <v-btn size="small" variant="text" :disabled="!at" @click="at = ''">Now</v-btn>
    </div>
  </div>

  <LoadState :ready="!!chart.data.value" :error="chart.error.value" />
  <div v-if="chart.data.value" class="overflow-x-auto">
    <v-table class="classic-table chart" density="compact">
      <tbody>
        <tr class="font-weight-bold">
          <th>Zone</th>
          <td v-for="z in zones" :key="z.zone" :class="{ bgg: z.zone === 'S' }">{{ z.description }}</td>
        </tr>
        <tr :class="{ now: !daylight }">
          <th>Standard Time</th>
          <td v-for="z in zones" :key="z.zone" :class="{ bgg: z.zone === 'S' }">{{ at_(z.gmt).day }}<br />{{ at_(z.gmt).time }}</td>
        </tr>
        <tr :class="{ now: daylight }">
          <th>Daylight Time</th>
          <td v-for="z in zones" :key="z.zone" :class="{ bgg: z.zone === 'S' }">{{ at_(z.gmt + 1).day }}<br />{{ at_(z.gmt + 1).time }}</td>
        </tr>
        <tr class="people">
          <th></th>
          <td v-for="z in zones" :key="z.zone" :class="{ bgg: z.zone === 'S' }">
            <div v-if="z.zone === 'S'"><b class="bgg-time">BGG Time</b></div>
            <div v-for="pl in z.people" :key="pl.id" :class="{ 'font-weight-bold': pl.name === user.name }">
              <router-link :to="playerUrl(pl.name)">{{ pl.name }}</router-link>
            </div>
          </td>
        </tr>
      </tbody>
    </v-table>
  </div>
  <p class="mt-2">Don't see your name? Fill out your profile (the time zone is on it).</p>
</template>

<style scoped>
.chart {
  width: fit-content;
}
.chart th {
  text-align: left;
  white-space: nowrap;
}
.chart td {
  white-space: nowrap;
}
.people td {
  vertical-align: top;
}
/* The row in use now and the BGG column: white, as the old chart. */
.chart .now td,
.chart td.bgg {
  background: #fff !important;
}
.chart .now td.bgg {
  font-weight: bold;
}
.bgg-time {
  color: maroon;
}
</style>
