<!-- The front page: game counts, the filter, and the panels in two columns (in progress
     and recently ended on the left, sign-ups on the right, as today). Panels, columns,
     sorting and filters are the player's own choice (Customize, the column pickers,
     the filter bar). -->
<script setup lang="ts">
import { mdiCog } from '@mdi/js'
import { storeToRefs } from 'pinia'
import { computed, onMounted, ref } from 'vue'
import CustomizeDialog from '@/components/CustomizeDialog.vue'
import FilterBar from '@/components/FilterBar.vue'
import GamePanel from '@/components/GamePanel.vue'
import { COMPLEXITIES } from '@/lib/frontPage'
import { panelDef, type PanelDef, type PanelRow, type Side } from '@/lib/panels'
import { useFrontPageStore } from '@/stores/frontPage'
import { useGamesStore } from '@/stores/games'

const games = useGamesStore()
const store = useFrontPageStore()
const { layout, filter } = storeToRefs(store)
const customizing = ref(false)

onMounted(() => {
  if (!games.data) games.load()
})

const COUNTS = [
  { key: 'all', title: 'Total', type: 'all' },
  { key: 'evil', title: 'Won by Evil', type: 'evil' },
  { key: 'good', title: 'Won by Good', type: 'good' },
  { key: 'other', title: 'Other type of game', type: 'other' },
  { key: 'in_progress', title: 'In Progress', type: 'in_progress' },
] as const

// A panel's rows after the filter. The complexity filter applies only to panels that
// have a Complexity column (the sign-ups): games in progress don't carry one.
function filtered(panel: PanelDef): PanelRow[] {
  const d = games.data
  if (!d) return []
  const f = filter.value
  const text = f.text?.trim().toLowerCase() ?? ''
  const byComplexity = f.complexities.length > 0 && panel.columns.some((c) => c.key === 'complex')
  return panel.rows(d).filter(
    (r) =>
      (!f.mineOnly || r.notifications.signed_up) &&
      (!byComplexity || (r.complex !== null && f.complexities.includes(r.complex))) &&
      (!text || r.title.toLowerCase().includes(text) || r.mods.some((m) => m.toLowerCase().includes(text))),
  )
}

function panelsOn(side: Side) {
  return layout.value.filter((p) => p.shown && p.side === side).map((p) => panelDef(p.id))
}
const left = computed(() => panelsOn('left'))
const right = computed(() => panelsOn('right'))

const snapshotDate = computed(() => (games.data ? new Date(games.data.exported_at).toLocaleString() : ''))
</script>

<template>
  <v-alert type="info" variant="tonal" density="compact" class="mb-4" closable>
    Mockup for approval: real data from the dev VM (its copy of the site is from December 16; snapshot taken
    {{ snapshotDate }}). The markers (signed up, new chat, needs a replacement) are made up, and the links go to the
    old addresses, which this mockup doesn't serve. Your layout, column and filter choices are kept in this browser.
  </v-alert>

  <h1 class="text-center mb-3">BGG Werewolf Stats</h1>

  <v-alert v-if="games.error" type="error" density="compact" class="mb-4">{{ games.error }}</v-alert>
  <v-progress-linear v-else-if="games.loading" indeterminate color="primary" class="mb-4" />

  <template v-if="games.data">
    <v-table class="counts mx-auto mb-6">
      <thead>
        <tr>
          <th v-for="c in COUNTS" :key="c.key" class="text-center">{{ c.title }}</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td v-for="c in COUNTS" :key="c.key" class="text-center">
            <a :href="`/show_games.php?type=${c.type}`">{{ games.data.stats[c.key] }}</a>
          </td>
        </tr>
      </tbody>
    </v-table>

    <FilterBar>
      <v-btn :prepend-icon="mdiCog" size="small" @click="customizing = true">Customize</v-btn>
    </FilterBar>

    <v-row>
      <v-col cols="12" md="5">
        <GamePanel v-for="p in left" :key="p.id" :panel="p" :rows="filtered(p)" />
      </v-col>
      <v-col cols="12" md="7">
        <GamePanel v-for="p in right" :key="p.id" :panel="p" :rows="filtered(p)" />
        <!-- One centred column: the heading over the badges, the badges over the two links. -->
        <div class="d-inline-flex flex-column align-center ga-1">
          <div class="font-weight-bold">Complexity Ratings</div>
          <div class="d-flex ga-1">
            <img v-for="c in COMPLEXITIES" :key="c" :src="`/images/${c}_large.png`" :alt="c" :title="c" />
          </div>
          <a href="/create_a_game.php" class="mt-1">Add a Game in Sign-up</a>
          <a href="/automod/new.php">Add an Automod Game</a>
        </div>
      </v-col>
    </v-row>
  </template>

  <CustomizeDialog v-model="customizing" />
</template>

<style scoped>
.counts {
  width: auto;
}
</style>
