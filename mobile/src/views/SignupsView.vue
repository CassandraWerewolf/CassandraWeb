<script setup lang="ts">
import type { PullToRefreshLoad } from '@/lib/pullToRefresh'
import { computed, onMounted } from 'vue'
import PageHeader from '@/components/PageHeader.vue'
import SignupCard from '@/components/SignupCard.vue'
import { useSignupsStore } from '@/stores/signups'

const signups = useSignupsStore()
onMounted(() => {
  if (!signups.loaded) signups.load()
})

async function refresh({ done }: PullToRefreshLoad) {
  await signups.load()
  done('ok')
}

const mine = computed(() => signups.list.filter((s) => s.i_am_in))
const subtitle = computed(() => {
  if (!signups.loaded) return ''
  const n = signups.list.length
  const m = mine.value.length
  const games = `${n} ${n === 1 ? 'game is' : 'games are'} looking for players`
  return m ? `${games}. You're signed up for ${m}.` : `${games}.`
})
</script>

<template>
  <v-pull-to-refresh @load="refresh">
    <div class="page">
      <PageHeader eyebrow="Join a game" title="Sign-ups" :subtitle="subtitle" />
      <div v-if="!signups.loaded" class="stack">
        <v-skeleton-loader v-for="n in 3" :key="n" type="article" class="glass skel" />
      </div>
      <div v-else class="stack">
        <SignupCard v-for="s in signups.list" :key="s.id" :signup="s" />
      </div>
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
</style>
