<!-- Games feed: the one most urgent game as a hero, then every game by soonest dusk,
     then a sideways strip of games open for sign-up. Pull down to refresh. -->
<script setup lang="ts">
import { mdiChevronLeft, mdiChevronRight, mdiWeb } from '@mdi/js'
import { endCanceledPull, type PullToRefreshLoad } from '@/lib/pullToRefresh'
import { computed, ref } from 'vue'
import LoadError from '@/components/LoadError.vue'
import PageHeader from '@/components/PageHeader.vue'
import GameCard from '@/components/GameCard.vue'
import SignupCard from '@/components/SignupCard.vue'
import SignupFilterButton from '@/components/SignupFilterButton.vue'
import GameActionSheet from '@/components/GameActionSheet.vue'
import { useGamesStore } from '@/stores/games'
import { useSignupsStore } from '@/stores/signups'
import { useChatStore } from '@/stores/chat'
import { useSessionStore } from '@/stores/session'
import { formatCountdown, useNow } from '@/composables/useNow'

const games = useGamesStore()
const signups = useSignupsStore()
const chat = useChatStore()
const session = useSessionStore()

// One action sheet for the whole feed; a card's chip says which game.
const sheetOpen = ref(false)
const sheetGame = ref<number | null>(null)

function openActions(gameId: number) {
  sheetGame.value = gameId
  sheetOpen.value = true
}

async function refresh({ done }: PullToRefreshLoad) {
  await Promise.all([games.load(), signups.load(), chat.load()])
  done('ok')
}

const danger = computed(() => games.sorted.filter((g) => g.inDanger))
const hero = computed(() => danger.value[0] ?? null)
const rest = computed(() => games.sorted.filter((g) => g.id !== hero.value?.id))

// Ticks every second: the greeting and the countdowns follow the clock while the
// tab stays open (it stays mounted beside the others).
const now = useNow()

const greeting = computed(() => {
  const h = new Date(now.value).getHours()
  const part = h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
  return session.me ? `${part}, ${session.me.name}` : part
})

// The headline is the single most useful sentence for right now, most urgent first.
const headline = computed(() => {
  if (!games.loaded) return games.error ? 'The village is out of reach' : 'Checking the village…'
  const all = games.sorted
  if (all.length === 0) {
    const n = signups.shown.length
    return n ? `No games in play. ${n} open for sign-up` : 'No games in play'
  }
  const [onlyDanger] = danger.value
  if (danger.value.length === 1 && onlyDanger) return `On the block in ${onlyDanger.title}`
  if (danger.value.length > 1) return `On the block in ${danger.value.length} games`
  if (all.some((g) => g.nearMiss)) return 'One vote from the block'
  const nextDay = all.find((g) => g.phase === 'day' && g.nextDeadline !== null)
  if (nextDay?.nextDeadline) return `Next dusk in ${formatCountdown(new Date(nextDay.nextDeadline).getTime() - now.value)}`
  return 'Night falls on the village'
})
</script>

<template>
  <v-pull-to-refresh @load="refresh" @touchcancel="endCanceledPull">
    <div class="page">
      <PageHeader :title="headline" compact>
        <template #eyebrow>
          <div class="eyebrow">{{ greeting }}</div>
        </template>
      </PageHeader>

      <LoadError v-if="!games.loaded && games.error" :message="games.error" :retry="games.load" />
      <!-- First load: placeholders shaped like the cards -->
      <div v-else-if="!games.loaded" class="stack">
        <v-skeleton-loader v-for="n in 3" :key="n" type="list-item-avatar-two-line" class="glass skel" />
      </div>

      <template v-else>
        <GameCard v-if="hero" :game="hero" hero class="mb-4" @actions="openActions" />

        <div v-if="rest.length" class="eyebrow section">{{ hero ? 'Also in play' : 'By next dusk' }}</div>
        <TransitionGroup tag="div" name="list" class="stack">
          <GameCard v-for="g in rest" :key="g.id" :game="g" @actions="openActions" />
        </TransitionGroup>
      </template>

      <section v-if="signups.list.length" class="signups">
        <div class="section-head">
          <span class="eyebrow">Open for sign-up</span>
          <!-- Same filters and sort as the Sign-ups tab (sign-ups store). -->
          <SignupFilterButton />
        </div>
        <!-- Swipe on a phone; with a mouse, drag it or use the arrows (all Vuetify). A touch
             or press on the strip never starts a pull to refresh: a sideways swipe drifting
             down used to lock the strip (endCanceledPull). -->
        <p v-if="!signups.shown.length" class="none muted">No games match your filters.</p>
        <v-slide-group
          v-else
          class="strip"
          show-arrows="always"
          draggable
          scroll-snap="start"
          @touchstart.stop
          @mousedown.stop
        >
          <SignupCard v-for="s in signups.shown" :key="s.id" :signup="s" compact />
          <template #prev>
            <v-btn class="arrow" :icon="mdiChevronLeft" size="small" tabindex="-1" aria-label="Earlier sign-ups" />
          </template>
          <template #next>
            <v-btn class="arrow" :icon="mdiChevronRight" size="small" tabindex="-1" aria-label="More sign-ups" />
          </template>
        </v-slide-group>
      </section>

      <!-- The app's Full site tab, as the pill's 🌐: the player stays in the app. -->
      <router-link class="classic muted" to="/site" replace>
        <v-icon :icon="mdiWeb" size="16" /> Go to the full Cassandra site
      </router-link>
    </div>
    <GameActionSheet v-model="sheetOpen" :game-id="sheetGame" />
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
  margin: 8px 4px 10px;
}
.signups {
  margin-top: 32px;
}
.section-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin: 0 4px 10px;
}
.none {
  margin: 4px 4px 0;
  font-size: 0.9rem;
}
.strip {
  position: relative;
  margin: 0 -16px;
}
.strip :deep(.v-slide-group__container) {
  scroll-padding-inline: 16px; /* cards settle in line with the page, not at the edge */
}
.strip :deep(.v-slide-group__content) {
  gap: 12px;
  padding: 2px 16px 8px;
}
/* The arrows float over the strip's edges instead of taking columns beside it.
   Vuetify renders them always (its own rule hides them in windows under 1280px);
   here they go away at either end, and on touch screens, which swipe. */
.strip :deep(.v-slide-group__prev),
.strip :deep(.v-slide-group__next) {
  position: absolute;
  top: 0;
  bottom: 8px;
  z-index: 1;
  min-width: 0;
  pointer-events: none;
}
.strip :deep(.v-slide-group__prev) {
  left: 8px;
}
.strip :deep(.v-slide-group__next) {
  right: 8px;
}
.strip :deep(.v-slide-group__prev--disabled),
.strip :deep(.v-slide-group__next--disabled) {
  visibility: hidden;
}
.arrow {
  pointer-events: auto;
  background: rgba(var(--v-theme-surface), 0.85) !important;
  color: rgb(var(--v-theme-on-surface)) !important;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.12);
  backdrop-filter: blur(8px);
}
@media not ((hover: hover) and (pointer: fine)) {
  .strip :deep(.v-slide-group__prev),
  .strip :deep(.v-slide-group__next) {
    display: none;
  }
}
.classic {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin: 36px 0 8px;
  font-size: 0.85rem;
  text-decoration: none;
}
.list-move,
.list-enter-active {
  transition: all 0.3s ease;
}
.list-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
</style>
