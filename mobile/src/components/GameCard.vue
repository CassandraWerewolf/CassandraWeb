<!-- One active game. `hero` = the big "needs you now" card at the top of the feed.
     Tapping opens the BGG thread at your first unread post. -->
<script setup lang="ts">
import { mdiAlertCircle, mdiAlertOutline, mdiCheckCircleOutline, mdiChevronRight, mdiLightningBolt, mdiLockCheckOutline, mdiMoonWaningCrescent, mdiOpenInNew, mdiShieldCheckOutline } from '@mdi/js'
import { computed } from 'vue'
import DuskRing from './DuskRing.vue'
import { duskProgress, formatCountdown, isSoon, useNow } from '@/composables/useNow'
import { useSessionStore } from '@/stores/session'
import type { GameView } from '@/stores/games'
import type { AutoVt } from '@/lib/voteLead'

const props = withDefaults(defineProps<{ game: GameView; hero?: boolean }>(), { hero: false })

const now = useNow()
const isDay = computed(() => props.game.phase === 'day')
// The next dusk by day, the next dawn by night; null when the game has no deadline set.
const msLeft = computed(() =>
  props.game.nextDeadline === null ? null : new Date(props.game.nextDeadline).getTime() - now.value,
)
const countdown = computed(() => (msLeft.value === null ? '—' : formatCountdown(msLeft.value)))
const clockLabel = computed(() => (msLeft.value === null ? 'no deadline' : isDay.value ? 'to dusk' : 'to dawn'))
const s = computed(() => props.game.standing)

const session = useSessionStore()
const TIEBREAK: Record<AutoVt, string | null> = { lhlv: 'Longest held last vote', lhv: 'Longest held vote', No: null }
// The name the tally shows for you: your alias in a vote-by-alias game. The
// server marks your line, so it's found under an alias too.
const alias = computed(() => (s.value.myName && s.value.myName !== session.me?.name ? s.value.myName : null))

// One plain-English line about where you stand.
const standingText = computed(() => {
  const st = s.value
  if (!isDay.value) return 'Night: no voting until dawn'
  if (st.topVotes === 0) return 'No votes cast yet'
  const rivals = st.tied.filter((n) => n !== st.myName)
  if (st.iLead && rivals.length && st.tiebreak) return `Tied ${st.myVotes}–${st.topVotes} with ${rivals.join(', ')}. ${TIEBREAK[st.tiebreak]} puts you ahead`
  if (st.iLead && rivals.length) return `Tied ${st.myVotes}–${st.topVotes} with ${rivals.join(', ')}. No tiebreaker set`
  if (st.iLead) return `You lead with ${st.myVotes} ${st.myVotes === 1 ? 'vote' : 'votes'}`
  if (st.iTied) return `Tied for the lead. ${(st.tiebreak && TIEBREAK[st.tiebreak]) ?? 'Tiebreak'} favors ${st.leaders.join(', ')}`
  if (st.myVotes === 0) return `${st.leaders.join(', ')} leads with ${st.topVotes}`
  return `${st.leaders.join(', ')} leads with ${st.topVotes}. You have ${st.myVotes}`
})

const nearMiss = computed(() => props.game.nearMiss)

const cardTone = computed(() => {
  if (props.game.inDanger) return 'danger'
  if (nearMiss.value || (isDay.value && msLeft.value !== null && isSoon(msLeft.value))) return 'soon'
  return 'calm'
})

// Your bar: red only when you lead the vote, moonlight otherwise.
const barColor = computed(() => (cardTone.value === 'danger' ? 'danger' : 'primary'))

const phaseLabel = computed(() => `${isDay.value ? 'Day' : 'Night'} ${props.game.day}`)
const metaLabel = computed(() => (props.game.number === null ? phaseLabel.value : `${phaseLabel.value} · #${props.game.number}`))
// No thread yet (rare for a running game): the card opens nothing.
const url = computed(() => (props.game.threadId === null ? undefined : `https://boardgamegeek.com/thread/${props.game.threadId}/new`))

// The tally on the card: up to 5 players with votes, in tally order. If you
// have votes but aren't in the top 5, your row is added; with none, "You 0".
const TOP = 5
const voteRows = computed(() => {
  const st = s.value
  const rows = st.ranked.slice(0, TOP).map((r) => ({ name: r.name, votes: r.votes, locked: r.locked, you: r.mine }))
  if (!rows.some((r) => r.you)) {
    const mine = st.ranked.find((r) => r.mine)
    rows.push({ name: mine?.name ?? 'You', votes: mine?.votes ?? 0, locked: mine?.locked ?? 0, you: true })
  }
  return rows
})
// The key only when the card shows both kinds of vote.
const showKey = computed(
  () => voteRows.value.some((r) => r.locked > 0) && voteRows.value.some((r) => r.votes > r.locked),
)

const emit = defineEmits<{ actions: [gameId: number] }>()

// Where you are with game orders; tapping opens the order sheet. No chip when
// your seat has no actions in this game.
const actionChip = computed(() => {
  const a = props.game.orders
  if (!a || !a.alive) return null
  if (a.locked) return { text: 'Locked for dawn', icon: mdiLockCheckOutline, tone: 'ok' }
  // None, some or all orders in. Nothing is required ("use it or lose it"),
  // but a forgotten second order is worth a nudge.
  if (a.orderCount === 0) return { text: 'Action needed', icon: mdiLightningBolt, tone: 'warn' }
  if (a.orderCount < a.actionCount) {
    return { text: `${a.orderCount} of ${a.actionCount} orders in`, icon: mdiLightningBolt, tone: 'some' }
  }
  const all = a.actionCount > 1 ? 'All orders in' : 'Order in'
  return { text: `${all} · not locked`, icon: mdiCheckCircleOutline, tone: 'plain' }
})
</script>

<template>
  <v-card class="game glass" :class="[`tone-${cardTone}`, { hero }]">
    <!-- The whole card opens BGG; the action chip sits above this link. -->
    <a
      v-if="url"
      :href="url"
      target="_blank"
      rel="noopener"
      class="hit"
      :aria-label="`${game.title}, ${phaseLabel}, ${msLeft === null ? 'no deadline set' : `${countdown} ${clockLabel}`}. ${standingText}. Opens the BGG thread.`"
    />
    <div v-if="hero" class="alert eyebrow">
      <span class="pulse" /> You lead the vote
    </div>

    <div class="row">
      <DuskRing :progress="msLeft === null ? 0 : duskProgress(msLeft)" :phase="game.phase" :tone="cardTone" :size="hero ? 64 : 52" />
      <div class="main">
        <div class="meta eyebrow">{{ metaLabel }}</div>
        <div class="title display">{{ game.title }}</div>
        <div v-if="game.parentTitle" class="parent">in {{ game.parentTitle }}</div>
      </div>
      <div class="clock">
        <div class="time nums">{{ countdown }}</div>
        <div class="eyebrow">{{ clockLabel }}</div>
      </div>
    </div>

    <div class="standing">
      <!-- Each bar: votes that can still change in the usual color; nightfall-locked
           votes (the main bar, from the left) darker with an outline. -->
      <div v-if="isDay && s.topVotes > 0" class="bars" aria-hidden="true">
        <template v-for="r in voteRows" :key="r.name">
          <span class="who" :class="{ me: r.you }">
            <template v-if="r.you">You<span v-if="alias" class="alias"> · {{ alias }}</span></template>
            <template v-else>{{ r.name }}</template>
          </span>
          <v-progress-linear
            class="vote-bar"
            :class="{ you: r.you, 'part-locked': r.locked > 0 && r.locked < r.votes }"
            :max="s.topVotes"
            :model-value="r.locked"
            :buffer-value="r.votes"
            :buffer-color="r.you ? barColor : 'on-surface'"
            :style="r.you ? { '--bar': `var(--v-theme-${barColor})` } : undefined"
            :buffer-opacity="r.you ? 1 : 0.28"
            bg-color="on-surface"
            :bg-opacity="0.07"
            height="6"
            rounded
            rounded-bar
          />
          <span class="count nums">{{ r.votes }}</span>
        </template>
        <div v-if="showKey" class="key">
          <span><v-progress-linear class="vote-bar swatch" :model-value="1" :max="1" bg-color="on-surface" :bg-opacity="0" height="6" rounded rounded-bar />Nightfall (locked)</span>
          <span><v-progress-linear class="vote-bar swatch" :buffer-value="1" :max="1" buffer-color="on-surface" :buffer-opacity="0.28" bg-color="on-surface" :bg-opacity="0" height="6" rounded rounded-bar />Vote</span>
        </div>
      </div>
      <div class="text">
        <v-icon
          :icon="game.inDanger ? mdiAlertCircle : nearMiss ? mdiAlertOutline : isDay ? mdiShieldCheckOutline : mdiMoonWaningCrescent"
          size="16"
        />
        <span>{{ standingText }}</span>
      </div>
      <v-chip
        v-if="actionChip"
        class="action-chip"
        :color="actionChip.tone === 'warn' || actionChip.tone === 'some' ? 'warning' : actionChip.tone === 'ok' ? 'success' : undefined"
        :variant="actionChip.tone === 'some' ? 'outlined' : 'tonal'"
        link
        :prepend-icon="actionChip.icon"
        :append-icon="mdiChevronRight"
        :aria-label="`Game actions: ${actionChip.text}`"
        @click="emit('actions', game.id)"
      >
        {{ actionChip.text }}
      </v-chip>
    </div>

    <v-icon class="open" :icon="mdiOpenInNew" size="16" />
  </v-card>
</template>

<style scoped>
.game {
  padding: 16px;
  border-radius: 24px;
  transition: transform 0.15s ease, box-shadow 0.3s;
}
.game:has(.hit:active) {
  transform: scale(0.985);
}
.hit {
  position: absolute;
  inset: 0;
  z-index: 1;
  border-radius: inherit;
}
.hit:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}
.action-chip {
  z-index: 2; /* above the card link */
  display: flex;
  width: fit-content;
  margin: 12px auto 0; /* centered under the tally and status line */
  font-weight: 600;
}
.action-chip:active {
  transform: scale(0.96);
}
.action-chip :deep(.v-chip__append) {
  opacity: 0.6;
}
.row {
  display: flex;
  align-items: center;
  gap: 14px;
}
.main {
  flex: 1;
  min-width: 0;
}
.title {
  font-size: 1.08rem;
  font-weight: 600;
  line-height: 1.25;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.parent {
  margin-top: 2px;
  font-size: 0.78rem;
  opacity: 0.7;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.meta {
  margin-bottom: 2px;
}
.clock {
  text-align: right;
  flex: none;
}
.time {
  font-size: 1.35rem;
  font-weight: 700;
  line-height: 1.1;
}
.standing {
  /* Full card width, under the timer too: screen space is precious on a phone. */
  margin-top: 14px;
}
.bars {
  display: grid;
  grid-template-columns: minmax(40px, max-content) 1fr 20px;
  align-items: center;
  column-gap: 10px;
  row-gap: 6px;
  margin-bottom: 10px;
  font-size: 0.8rem;
}
.who {
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: rgba(var(--v-theme-on-surface), 0.72);
}
.count {
  text-align: right;
  font-weight: 700;
}
.who.me {
  color: rgb(var(--v-theme-on-surface));
}
/* Your alias in a vote-by-alias game: the tally's name for you, quieter. */
.who .alias {
  color: rgba(var(--v-theme-on-surface), 0.55);
  font-weight: 400;
}
/* Nightfall-locked votes are Vuetify's main bar (from the left). Darker means
   closer to death, so they're the bar's color mixed toward black (darker in
   both themes), outlined in that color so each one stays countable. Votes
   that can still change are the buffer bar in the usual color. Vuetify has
   no prop for a mixed fill or an outline, hence this CSS. */
.vote-bar {
  --bar: var(--v-theme-on-surface);
}
.vote-bar :deep(.v-progress-linear__determinate) {
  background: color-mix(in srgb, rgb(var(--bar)) 25%, black);
  box-shadow: inset 0 0 0 1px rgba(var(--bar), 0.45);
}
.vote-bar.you :deep(.v-progress-linear__determinate) {
  background: color-mix(in srgb, rgb(var(--bar)) 45%, black);
  box-shadow: inset 0 0 0 1px rgb(var(--bar));
}
/* Where the locked part meets the rest, keep the join square. */
.vote-bar.part-locked :deep(.v-progress-linear__determinate) {
  border-radius: 9999px 0 0 9999px;
}
.key {
  grid-column: 1 / -1;
  display: flex;
  gap: 16px;
  margin-top: 2px;
  font-size: 0.72rem;
  color: rgba(var(--v-theme-on-surface), 0.6);
}
.key span {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.swatch {
  width: 18px;
  flex: none;
}
.text {
  display: flex;
  gap: 6px;
  align-items: flex-start;
  font-size: 0.86rem;
  line-height: 1.35;
  color: rgba(var(--v-theme-on-surface), 0.72);
}
.text .v-icon {
  margin-top: 1px;
}
.open {
  position: absolute;
  top: 12px;
  right: 12px;
  opacity: 0.3;
}
.hero .open {
  display: none;
}
.clock {
  padding-right: 14px;
}

/* Tones */
.tone-soon {
  border-color: rgba(var(--v-theme-warning), 0.55);
}
.tone-soon .time,
.tone-soon .text {
  color: rgb(var(--v-theme-warning));
}
.tone-danger {
  border-color: rgba(var(--v-theme-danger), 0.75);
  background:
    linear-gradient(160deg, rgba(var(--v-theme-danger), 0.2), rgba(var(--v-theme-danger), 0.04) 60%),
    rgba(var(--v-theme-surface), 0.85) !important;
  animation: glow 2.6s ease-in-out infinite;
}
.tone-danger .time,
.tone-danger .text {
  color: rgb(var(--v-theme-danger));
}
@keyframes glow {
  0%,
  100% {
    box-shadow: 0 0 0 0 rgba(var(--v-theme-danger), 0), 0 8px 28px rgba(var(--v-theme-danger), 0.18);
  }
  50% {
    box-shadow: 0 0 0 4px rgba(var(--v-theme-danger), 0.12), 0 8px 36px rgba(var(--v-theme-danger), 0.32);
  }
}

/* Hero */
.hero {
  padding: 20px;
  border-radius: 28px;
}
.hero .title {
  font-size: 1.45rem;
}
.hero .time {
  font-size: 2rem;
}
.alert {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 14px;
  color: rgb(var(--v-theme-danger));
  opacity: 1;
}
.pulse {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: rgb(var(--v-theme-danger));
  animation: pulse 1.4s ease-out infinite;
}
@keyframes pulse {
  0% {
    box-shadow: 0 0 0 0 rgba(var(--v-theme-danger), 0.7);
  }
  100% {
    box-shadow: 0 0 0 10px rgba(var(--v-theme-danger), 0);
  }
}
</style>
