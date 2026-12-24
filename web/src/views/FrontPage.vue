<!-- The front page: the filter, and the panels in two columns (in progress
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

  <!-- The game counts (Total, won by each side, other, in progress) moved to the Fun Stats
       page, under its title (Todd, 2026-12-24). -->
  <h1 class="text-center mb-3">BGG Werewolf Stats</h1>

  <v-alert v-if="games.error" type="error" density="compact" class="mb-4">{{ games.error }}</v-alert>
  <v-progress-linear v-else-if="games.loading" indeterminate color="primary" class="mb-4" />

  <template v-if="games.data">
    <FilterBar>
      <v-btn :prepend-icon="mdiCog" size="small" @click="customizing = true">Customize</v-btn>
    </FilterBar>

    <v-row>
      <v-col cols="12" md="5">
        <GamePanel v-for="p in left" :key="p.id" :panel="p" :rows="filtered(p)" />
      </v-col>
      <v-col cols="12" md="7">
        <GamePanel v-for="p in right" :key="p.id" :panel="p" :rows="filtered(p)" />
        <!-- No complexity legend: the filter bar's chips already show each badge with its name. -->
        <div class="d-flex flex-column">
          <a href="/create_a_game.php">Add a Game in Sign-up</a>
          <a href="/automod/new.php">Add an Automod Game</a>
        </div>
      </v-col>
    </v-row>
  </template>

  <CustomizeDialog v-model="customizing" />
</template>
