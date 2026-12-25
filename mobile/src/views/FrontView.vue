<!-- The front page tab, left of Games: the site's front page cut to fit a phone.
     Games in progress (Fast, then Standard) and the recently ended, each with your
     markers (you're in it, new chat, needs a replacement). Sign-ups aren't repeated:
     the Sign-ups tab has them all, so here is a count of each kind and a way there.
     The same lists as the desktop front page (stores/front.ts); a live game event
     refreshes them. Tapping a game opens its page on the full site. Pull down to refresh. -->
<script setup lang="ts">
import {
  mdiAccountCheck,
  mdiAccountSwitchOutline,
  mdiChatProcessingOutline,
  mdiChevronRight,
  mdiLightningBolt,
  mdiOpenInNew,
  mdiWeatherNight,
  mdiWeatherSunny,
  mdiWeb,
} from '@mdi/js'
import type { FrontGame } from 'cassy-shared/api'
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import PageHeader from '@/components/PageHeader.vue'
import type { PullToRefreshLoad } from '@/lib/pullToRefresh'
import { COMPLEXITY } from '@/lib/signups'
import { bggClockToday, formatClockZone } from '@/lib/time'
import { useNow } from '@/composables/useNow'
import { useFrontStore } from '@/stores/front'

const store = useFrontStore()
const router = useRouter()
// Dusk and dawn follow the Settings clock and zone; the minute ticks keep "today" right.
const now = useNow()

async function refresh({ done }: PullToRefreshLoad) {
  await store.load().catch(() => {})
  done('ok')
}

const playing = computed(() => (store.front ? store.front.inProgressFast.length + store.front.inProgressStandard.length : 0))
const title = computed(() => {
  if (!store.front) return 'The village square'
  return playing.value === 1 ? '1 game in play' : `${playing.value} games in play`
})

const sections = computed(() => {
  const f = store.front
  if (!f) return []
  return [
    { key: 'fast', title: 'Fast games', games: f.inProgressFast, ended: false },
    { key: 'standard', title: 'Standard games', games: f.inProgressStandard, ended: false },
    { key: 'ended', title: 'Recently ended', games: f.recentlyEnded, ended: true },
  ].filter((s) => s.games.length > 0)
})

const signupCounts = computed(() => {
  const f = store.front
  return f
    ? [
        { label: 'Fast', value: f.signupFast.length },
        { label: 'Standard', value: f.signupStandard.length },
        { label: 'Start when full', value: f.signupWhenFull.length },
      ]
    : []
})
const signupTotal = computed(() => signupCounts.value.reduce((n, c) => n + c.value, 0))

/** "20 min", "12 h", "1 d 12 h". */
function length(minutes: number | null): string | null {
  if (minutes === null) return null
  if (minutes < 60) return `${minutes} min`
  const hours = Math.round(minutes / 60)
  return hours < 24 ? `${hours} h` : `${Math.floor(hours / 24)} d${hours % 24 ? ` ${hours % 24} h` : ''}`
}
/** A BGG clock time in the Settings zone and clock: "6:00 PM CST". */
const clock = (hhmm: string | null) => (hhmm ? formatClockZone(bggClockToday(hhmm, now.value)) : null)

const phaseName = (g: FrontGame) => `${g.phase === 'day' ? 'Day' : 'Night'} ${g.day}`
/** The line under a game's title: where it stands, and its next deadline or speed. */
function detail(g: FrontGame, ended: boolean): string {
  if (ended) return `Ended in ${phaseName(g)}`
  if (g.dayMinutes !== null || g.nightMinutes !== null) {
    return [phaseName(g), [length(g.dayMinutes) && `${length(g.dayMinutes)} days`, length(g.nightMinutes) && `${length(g.nightMinutes)} nights`].filter(Boolean).join(', ')].join(' · ')
  }
  const next = g.phase === 'day' ? clock(g.dusk) && `dusk ${clock(g.dusk)}` : clock(g.dawn) && `dawn ${clock(g.dawn)}`
  return next ? `${phaseName(g)} · ${next}` : phaseName(g)
}
const moderators = (g: FrontGame) => (g.moderators.length ? `Mod: ${g.moderators.map((m) => m.name).join(', ')}` : '')
const gameUrl = (g: FrontGame) => (g.threadId ? `/game/${g.threadId}` : undefined)

function toSignups() {
  router.replace('/signups') // as a tab change: Back leaves the tabs
}
</script>

<template>
  <v-pull-to-refresh @load="refresh">
    <div class="page">
      <PageHeader eyebrow="Front page" :title="title" compact />

      <v-alert v-if="store.error" type="error" variant="tonal" rounded="xl" density="compact" class="mb-4">{{ store.error }}</v-alert>

      <div v-if="!store.front && !store.error" class="stack">
        <v-skeleton-loader v-for="n in 3" :key="n" type="list-item-two-line@3" class="glass skel" />
      </div>

      <section v-for="s in sections" :key="s.key" class="section">
        <div class="eyebrow head">
          <v-icon v-if="s.key === 'fast'" :icon="mdiLightningBolt" size="14" />
          {{ s.title }}
          <span class="count">{{ s.games.length }}</span>
        </div>
        <v-list class="glass card" :class="{ ended: s.ended }" lines="two" bg-color="transparent">
          <v-list-item
            v-for="g in s.games"
            :key="g.id"
            class="row"
            :href="gameUrl(g)"
            :aria-label="`${g.title}, ${detail(g, s.ended)}${store.markers(g.id).signedUp ? ', you are in it' : ''}${store.markers(g.id).newChat ? ', new chat' : ''}${store.markers(g.id).needsReplacement ? ', needs a replacement' : ''}`"
          >
            <template #prepend>
              <v-avatar size="38" class="level" :style="{ '--c': COMPLEXITY[g.complex].color }">
                <v-icon :icon="COMPLEXITY[g.complex].icon" size="22" />
              </v-avatar>
            </template>
            <v-list-item-title class="title">
              <span v-if="g.number" class="num nums">#{{ g.number }}</span>
              {{ g.title }}
            </v-list-item-title>
            <v-list-item-subtitle class="sub">
              <v-icon v-if="!s.ended" :icon="g.phase === 'day' ? mdiWeatherSunny : mdiWeatherNight" size="14" class="phase" />
              {{ detail(g, s.ended) }}
            </v-list-item-subtitle>
            <v-list-item-subtitle v-if="moderators(g)" class="sub mods">{{ moderators(g) }}</v-list-item-subtitle>
            <div v-if="store.markers(g.id).needsReplacement" class="needs">
              <v-icon :icon="mdiAccountSwitchOutline" size="14" /> Needs a replacement
            </div>
            <template #append>
              <div class="marks" aria-hidden="true">
                <v-icon v-if="store.markers(g.id).newChat" :icon="mdiChatProcessingOutline" size="20" class="mark chat" />
                <v-icon v-if="store.markers(g.id).signedUp" :icon="mdiAccountCheck" size="20" class="mark in" />
              </div>
            </template>
          </v-list-item>
        </v-list>
      </section>

      <!-- Sign-ups: counted here, listed on the Sign-ups tab. -->
      <section v-if="store.front" class="section">
        <div class="eyebrow head">Open for sign-up <span class="count">{{ signupTotal }}</span></div>
        <div class="glass card signups">
          <div class="tiles">
            <div v-for="c in signupCounts" :key="c.label" class="tile">
              <div class="value display nums">{{ c.value }}</div>
              <div class="label muted">{{ c.label }}</div>
            </div>
          </div>
          <v-btn block rounded="pill" variant="tonal" color="primary" :append-icon="mdiChevronRight" @click="toSignups">See sign-ups</v-btn>
        </div>
      </section>

      <div v-if="store.front" class="key muted">
        <span><v-icon :icon="mdiAccountCheck" size="15" class="in" /> You're in it</span>
        <span><v-icon :icon="mdiChatProcessingOutline" size="15" class="chat" /> New chat</span>
      </div>

      <a class="classic muted" href="/">
        <v-icon :icon="mdiWeb" size="16" /> The front page on the full site <v-icon :icon="mdiOpenInNew" size="14" />
      </a>
    </div>
  </v-pull-to-refresh>
</template>

<style scoped>
.stack {
  display: grid;
  gap: 12px;
}
.skel {
  border-radius: 24px;
  background: transparent;
}
.section {
  margin-bottom: 22px;
}
.head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 4px 10px;
}
.count {
  margin-left: 2px;
  padding: 0 7px;
  border-radius: 99px;
  font-size: 0.68rem;
  letter-spacing: 0.04em;
  background: rgba(var(--v-theme-on-surface), 0.1);
}
.card {
  border-radius: 24px;
  overflow: hidden;
  padding: 4px 0;
}
.row {
  padding: 10px 12px 10px 14px !important;
}
.row + .row {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.07);
}
.row :deep(.v-list-item__spacer) {
  width: 12px !important;
}
/* The complexity badge, in its level's color. */
.level {
  color: var(--c);
  background: color-mix(in srgb, var(--c) 16%, transparent);
  border: 1px solid color-mix(in srgb, var(--c) 40%, transparent);
}
.title {
  font-weight: 650;
  font-size: 0.98rem;
  white-space: normal;
  line-height: 1.3;
}
.num {
  font-weight: 500;
  font-size: 0.8rem;
  opacity: 0.55;
  margin-right: 2px;
}
.sub {
  font-size: 0.8rem;
  opacity: 0.75 !important;
  -webkit-line-clamp: 1 !important;
}
.mods {
  opacity: 0.55 !important;
}
.phase {
  margin: -2px 2px 0 0;
  opacity: 0.8;
}
.ended .row {
  opacity: 0.85;
}
/* Needs a replacement: amber, "act soon" (red is only for leading the vote). */
.needs {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: 6px;
  padding: 2px 10px;
  border-radius: 99px;
  font-size: 0.72rem;
  font-weight: 650;
  color: rgb(var(--v-theme-warning));
  background: rgba(var(--v-theme-warning), 0.14);
}
.marks {
  display: flex;
  gap: 6px;
  margin-left: 6px;
}
.in {
  color: rgb(var(--v-theme-primary));
}
.chat {
  color: rgb(var(--v-theme-primary));
  opacity: 0.8;
}
.signups {
  padding: 16px;
}
.tiles {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
  margin-bottom: 14px;
}
.tile {
  text-align: center;
  padding: 10px 4px;
  border-radius: 16px;
  background: rgba(var(--v-theme-on-surface), 0.05);
}
.value {
  font-size: 1.6rem;
  font-weight: 600;
  line-height: 1.1;
}
.label {
  font-size: 0.75rem;
  margin-top: 2px;
}
.key {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px 16px;
  margin: 4px 0 18px;
  font-size: 0.75rem;
}
.key span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.classic {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 0 12px;
  font-size: 0.85rem;
  text-decoration: none;
}
</style>
