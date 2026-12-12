<!-- One active game. `hero` = the big "needs you now" card at the top of the feed.
     Tapping opens the BGG thread at your first unread post. -->
<script setup lang="ts">
import { computed } from 'vue'
import DuskRing from './DuskRing.vue'
import { duskProgress, formatCountdown, isSoon, useNow } from '@/composables/useNow'
import { useSessionStore } from '@/stores/session'
import type { GameView } from '@/stores/games'
import type { AutoVt } from '@/api/types'

const props = withDefaults(defineProps<{ game: GameView; hero?: boolean }>(), { hero: false })

const now = useNow()
const msLeft = computed(() => new Date(props.game.next_dusk).getTime() - now.value)
const isDay = computed(() => props.game.phase === 'day')
const s = computed(() => props.game.standing)

const session = useSessionStore()
const me = computed(() => session.me?.name)
const TIEBREAK: Record<AutoVt, string | null> = { lhlv: 'Longest held last vote', lhv: 'Longest held vote', No: null }

// One plain-English line about where you stand.
const standingText = computed(() => {
  const st = s.value
  if (!isDay.value) return 'Night: no voting until dawn'
  if (st.topVotes === 0) return 'No votes cast yet'
  const myName = me.value
  const rivals = st.tied.filter((n) => n !== myName)
  if (st.iLead && rivals.length && st.tiebreak) return `Tied ${st.myVotes}–${st.topVotes} with ${rivals.join(', ')}. ${TIEBREAK[st.tiebreak]} puts you ahead`
  if (st.iLead && rivals.length) return `Tied ${st.myVotes}–${st.topVotes} with ${rivals.join(', ')}. No tiebreaker set`
  if (st.iLead) return `You lead with ${st.myVotes} ${st.myVotes === 1 ? 'vote' : 'votes'}`
  if (myName && st.tied.includes(myName)) return `Tied for the lead. ${(st.tiebreak && TIEBREAK[st.tiebreak]) ?? 'Tiebreak'} favours ${st.leaders.join(', ')}`
  if (st.myVotes === 0) return `${st.leaders.join(', ')} leads with ${st.topVotes}`
  return `${st.leaders.join(', ')} leads with ${st.topVotes}. You have ${st.myVotes}`
})

const nearMiss = computed(() => props.game.nearMiss)

const cardTone = computed(() => {
  if (props.game.inDanger) return 'danger'
  if (nearMiss.value || (isDay.value && isSoon(msLeft.value))) return 'soon'
  return 'calm'
})

const phaseLabel = computed(() => `${isDay.value ? 'Day' : 'Night'} ${props.game.day}`)
const url = computed(() => `https://boardgamegeek.com/thread/${props.game.thread_id}/new`)
const barPct = (n: number) => (s.value.topVotes ? Math.max(6, (n / s.value.topVotes) * 100) : 0)

const emit = defineEmits<{ actions: [gameId: number] }>()

// Where you are with game actions; tapping opens the action sheet.
const actionChip = computed(() => {
  const a = props.game.action_status
  if (!a) return null
  if (a.locked) return { text: 'Locked for dawn', icon: 'mdi-lock-check-outline', tone: 'ok' }
  if (a.has_actions && !a.submitted) return { text: 'Action needed', icon: 'mdi-lightning-bolt', tone: 'warn' }
  if (a.submitted) return { text: 'Order in · not locked', icon: 'mdi-check-circle-outline', tone: 'plain' }
  return { text: 'Not locked for dawn', icon: 'mdi-lock-open-variant-outline', tone: 'plain' }
})
</script>

<template>
  <div class="game glass" :class="[`tone-${cardTone}`, { hero }]">
    <!-- The whole card opens BGG; the action chip sits above this link. -->
    <a
      :href="url"
      target="_blank"
      rel="noopener"
      class="hit"
      :aria-label="`${game.title}, ${phaseLabel}, dusk in ${formatCountdown(msLeft)}. ${standingText}. Opens the BGG thread.`"
    />
    <div v-if="hero" class="alert eyebrow">
      <span class="pulse" /> You lead the vote
    </div>

    <div class="row">
      <DuskRing :progress="duskProgress(msLeft)" :phase="game.phase" :tone="cardTone" :size="hero ? 64 : 52" />
      <div class="main">
        <div class="meta eyebrow">{{ phaseLabel }} · #{{ game.number }}</div>
        <div class="title display">{{ game.title }}</div>
      </div>
      <div class="clock">
        <div class="time nums">{{ formatCountdown(msLeft) }}</div>
        <div class="eyebrow">to dusk</div>
      </div>
    </div>

    <div class="standing">
      <div v-if="isDay && s.topVotes > 0" class="bars" aria-hidden="true">
        <span class="who">You</span>
        <div class="bar you"><span :style="{ width: `${barPct(s.myVotes)}%` }" /></div>
        <span class="count nums">{{ s.myVotes }}</span>
        <template v-if="s.rival">
          <span class="who">{{ s.rival.name }}</span>
          <div class="bar top"><span :style="{ width: `${barPct(s.rival.votes)}%` }" /></div>
          <span class="count nums">{{ s.rival.votes }}</span>
        </template>
      </div>
      <div class="text">
        <v-icon
          :icon="game.inDanger ? 'mdi-alert-circle' : nearMiss ? 'mdi-alert-outline' : isDay ? 'mdi-shield-check-outline' : 'mdi-moon-waning-crescent'"
          size="16"
        />
        <span>{{ standingText }}</span>
      </div>
      <button
        v-if="actionChip"
        class="action-chip"
        :class="`chip-${actionChip.tone}`"
        :aria-label="`Game actions: ${actionChip.text}`"
        @click="emit('actions', game.id)"
      >
        <v-icon :icon="actionChip.icon" size="15" />
        {{ actionChip.text }}
        <v-icon icon="mdi-chevron-right" size="15" class="chev" />
      </button>
    </div>

    <v-icon class="open" icon="mdi-open-in-new" size="16" />
  </div>
</template>

<style scoped>
.game {
  position: relative;
  display: block;
  padding: 16px;
  border-radius: 24px;
  color: inherit;
  text-decoration: none;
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
  position: relative;
  z-index: 2; /* above the card link */
  display: flex;
  width: fit-content;
  align-items: center;
  gap: 6px;
  margin: 12px auto 0; /* centred under the tally and status line */
  padding: 6px 8px 6px 12px;
  border: 0;
  border-radius: 99px;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 600;
  cursor: pointer;
  background: rgba(var(--v-theme-on-surface), 0.08);
  color: rgba(var(--v-theme-on-surface), 0.8);
}
.action-chip:active {
  transform: scale(0.96);
}
.action-chip .chev {
  opacity: 0.6;
}
.chip-warn {
  background: rgba(var(--v-theme-warning), 0.16);
  color: rgb(var(--v-theme-warning));
}
.chip-ok {
  background: rgba(var(--v-theme-success), 0.14);
  color: rgb(var(--v-theme-success));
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
.bar {
  height: 5px;
  border-radius: 99px;
  background: rgba(var(--v-theme-on-surface), 0.07);
  overflow: hidden;
}
.bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  transition: width 0.4s ease;
}
.bar.you span {
  background: rgb(var(--v-theme-primary));
}
.bar.top span {
  background: rgba(var(--v-theme-on-surface), 0.28);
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
.tone-danger .bar.you span {
  background: rgb(var(--v-theme-danger));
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
