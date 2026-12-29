<script setup lang="ts">
import { mdiFilterRemoveOutline } from '@mdi/js'
import { endCanceledPull, type PullToRefreshLoad } from '@/lib/pullToRefresh'
import { computed } from 'vue'
import LoadError from '@/components/LoadError.vue'
import PageHeader from '@/components/PageHeader.vue'
import SignupCard from '@/components/SignupCard.vue'
import SignupFilterButton from '@/components/SignupFilterButton.vue'
import { useSignupsStore } from '@/stores/signups'

const signups = useSignupsStore()

async function refresh({ done }: PullToRefreshLoad) {
  await signups.load()
  done('ok')
}

const subtitle = computed(() => {
  if (!signups.loaded) return ''
  const n = signups.shown.length
  const m = signups.shown.filter((s) => s.iAmIn).length
  const games = `${n} ${n === 1 ? 'game is' : 'games are'} looking for players`
  return m ? `${games}. You're signed up for ${m}.` : `${games}.`
})
</script>

<template>
  <v-pull-to-refresh @load="refresh" @touchcancel="endCanceledPull">
    <div class="page">
      <PageHeader eyebrow="Join a game" title="Sign-ups" :subtitle="subtitle">
        <template #title-action>
          <SignupFilterButton v-if="signups.loaded" />
        </template>
      </PageHeader>

      <LoadError v-if="!signups.loaded && signups.error" :message="signups.error" :retry="signups.load" />
      <div v-else-if="!signups.loaded" class="stack">
        <v-skeleton-loader v-for="n in 3" :key="n" type="article" class="glass skel" />
      </div>
      <v-empty-state
        v-else-if="!signups.shown.length"
        :icon="mdiFilterRemoveOutline"
        title="No games match"
        text="Try other filters, or reset them."
        action-text="Reset filters"
        @click:action="signups.resetFilters()"
      />
      <TransitionGroup v-else tag="div" name="list" class="stack">
        <SignupCard v-for="s in signups.shown" :key="s.id" :signup="s" />
      </TransitionGroup>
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
/* Re-sorting slides the cards into place; filtered-out cards leave at once. */
.list-move,
.list-enter-active {
  transition: all 0.3s ease;
}
.list-enter-from {
  opacity: 0;
  transform: translateY(8px);
}
</style>
