<!-- Games feed: the one most urgent game as a hero, then every game by soonest dusk,
     then a sideways strip of games open for sign-up. Pull down to refresh. -->
<script setup lang="ts">
import type { PullToRefreshLoad } from '@/lib/pullToRefresh'
import { computed, onMounted, ref } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import GameCard from '@/components/GameCard.vue'
import SignupCard from '@/components/SignupCard.vue'
import SignupFilterButton from '@/components/SignupFilterButton.vue'
import GameActionSheet from '@/components/GameActionSheet.vue'
import AccountSheet from '@/components/AccountSheet.vue'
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
const accountOpen = ref(false)

function openActions(gameId: number) {
  sheetGame.value = gameId
  sheetOpen.value = true
}

onMounted(() => {
  if (!games.loaded) games.load()
  if (!signups.loaded) signups.load()
})

async function refresh({ done }: PullToRefreshLoad) {
  await Promise.all([games.load(), signups.load(), chat.load()])
  done('ok')
}

const danger = computed(() => games.sorted.filter((g) => g.inDanger))
const hero = computed(() => danger.value[0] ?? null)
const rest = computed(() => games.sorted.filter((g) => g.id !== hero.value?.id))

const greeting = computed(() => {
  const h = new Date().getHours()
  const part = h < 5 ? 'Up late' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'
  return session.me ? `${part}, ${session.me.name}` : part
})

// The headline is the single most useful sentence for right now, most urgent first.
const now = useNow()
const headline = computed(() => {
  if (!games.loaded) return 'Checking the village…'
  const all = games.sorted
  if (all.length === 0) {
    const n = signups.shown.length
    return n ? `No games in play. ${n} open for sign-up` : 'No games in play'
  }
  const [onlyDanger] = danger.value
  if (danger.value.length === 1 && onlyDanger) return `On the block in ${onlyDanger.title}`
  if (danger.value.length > 1) return `On the block in ${danger.value.length} games`
  if (all.some((g) => g.nearMiss)) return 'One vote from the block'
  const nextDay = all.find((g) => g.phase === 'day' && g.next_deadline !== null)
  if (nextDay?.next_deadline) return `Next dusk in ${formatCountdown(new Date(nextDay.next_deadline).getTime() - now.value)}`
  return 'Night falls on the village'
})
</script>

<template>
  <v-pull-to-refresh @load="refresh">
    <div class="page">
      <PageHeader :title="headline" compact>
        <template #eyebrow>
          <!-- Tap your name for the account sheet (log out, full site). -->
          <v-btn
            class="greeting eyebrow"
            variant="text"
            rounded="pill"
            size="small"
            append-icon="mdi-chevron-down"
            aria-label="Account and log out"
            @click="accountOpen = true"
          >
            {{ greeting }}
          </v-btn>
        </template>
      </PageHeader>

      <!-- First load: placeholders shaped like the cards -->
      <div v-if="!games.loaded" class="stack">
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
        <!-- Swipe on a phone; with a mouse, drag it or use the arrows (all Vuetify). -->
        <p v-if="!signups.shown.length" class="none muted">No games match your filters.</p>
        <v-slide-group v-else class="strip" show-arrows="always" draggable scroll-snap="start">
          <SignupCard v-for="s in signups.shown" :key="s.id" :signup="s" compact />
          <template #prev>
            <v-btn class="arrow" icon="mdi-chevron-left" size="small" tabindex="-1" aria-label="Earlier sign-ups" />
          </template>
          <template #next>
            <v-btn class="arrow" icon="mdi-chevron-right" size="small" tabindex="-1" aria-label="More sign-ups" />
          </template>
        </v-slide-group>
      </section>

      <a class="classic muted" href="https://cassandrawerewolf.com/">
        <v-icon icon="mdi-web" size="16" /> Go to the full Cassandra site
      </a>
    </div>
    <GameActionSheet v-model="sheetOpen" :game-id="sheetGame" />
    <AccountSheet v-model="accountOpen" />
  </v-pull-to-refresh>
</template>

<style scoped>
.greeting {
  /* A Vuetify text button that still reads as the page's small caps eyebrow line */
  height: auto;
  margin: -6px -8px;
  padding: 6px 8px;
  font-size: 0.72rem;
  letter-spacing: 0.12em;
  color: inherit;
}
.greeting :deep(.v-btn__append) {
  margin-inline-start: 2px;
}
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
