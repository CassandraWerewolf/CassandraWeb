<!-- The front page: the filter, and the panels in two columns (in progress
     and recently ended on the left, sign-ups on the right, as today). Panels, columns,
     sorting and filters are the player's own choice (Customize, the column pickers,
     the filter bar). Public: the lists come from GET /api/front (the same for
     everyone); logged in, your markers come from GET /api/front/markers. A live game
     event refreshes both (cassy-shared/queries). -->
<script setup lang="ts">
import { mdiCog } from '@mdi/js'
import { useQuery } from '@pinia/colada'
import { frontMarkersQuery, frontQuery } from 'cassy-shared/queries'
import { storeToRefs } from 'pinia'
import { computed, ref, watchEffect } from 'vue'
import CustomizeDialog from '@/components/CustomizeDialog.vue'
import FilterBar from '@/components/FilterBar.vue'
import GamePanel from '@/components/GamePanel.vue'
import { markersByGame, type FrontData } from '@/lib/frontPage'
import { panelDef, type PanelDef, type PanelRow, type Side } from '@/lib/panels'
import { useFrontPageStore } from '@/stores/frontPage'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
const store = useFrontPageStore()
const { layout, filter } = storeToRefs(store)
const customizing = ref(false)
watchEffect(() => (document.title = 'Cassandra'))

const front = useQuery(frontQuery)
const markers = useQuery(() => ({ ...frontMarkersQuery, enabled: user.loggedIn }))

const data = computed<FrontData | null>(() =>
  front.data.value ? { front: front.data.value, markers: user.loggedIn ? markersByGame(markers.data.value) : new Map() } : null,
)

// A panel's rows after the filter. The complexity filter applies only to panels that
// have a Complexity column (the sign-ups): games in progress don't carry one.
function filtered(panel: PanelDef): PanelRow[] {
  const d = data.value
  if (!d) return []
  const f = filter.value
  const text = f.text?.trim().toLowerCase() ?? ''
  const byComplexity = f.complexities.length > 0 && panel.columns.some((c) => c.key === 'complex')
  return panel.rows(d).filter(
    (r) =>
      (!f.mineOnly || !user.loggedIn || r.markers.signedUp) &&
      (!byComplexity || (r.complex !== null && f.complexities.includes(r.complex))) &&
      (!text || r.title.toLowerCase().includes(text) || r.moderators.some((m) => m.name.toLowerCase().includes(text))),
  )
}

// "My Games" only means something to a logged-in player.
function panelsOn(side: Side) {
  return layout.value
    .filter((p) => p.shown && p.side === side && (user.loggedIn || p.id !== 'myGames'))
    .map((p) => panelDef(p.id))
}
const left = computed(() => panelsOn('left'))
const right = computed(() => panelsOn('right'))
</script>

<template>
  <!-- The game counts (Total, won by each side, other, in progress) moved to the Fun Stats
       page, under its title (Todd, 2026-12-24). -->
  <h1 class="text-center mb-3">BGG Werewolf Stats</h1>

  <v-alert v-if="front.error.value && !data" type="error" density="compact" class="mb-4">
    {{ front.error.value.message }}
  </v-alert>
  <v-progress-linear v-else-if="!data" indeterminate color="primary" class="mb-4" />

  <template v-if="data">
    <FilterBar>
      <v-btn :prepend-icon="mdiCog" size="small" @click="customizing = true">Customize</v-btn>
    </FilterBar>

    <v-row>
      <v-col cols="12" md="5">
        <GamePanel v-for="p in left" :key="p.id" :panel="p" :rows="filtered(p)" />
      </v-col>
      <v-col cols="12" md="7">
        <GamePanel v-for="p in right" :key="p.id" :panel="p" :rows="filtered(p)" />
        <!-- No complexity legend: the filter bar's chips already show each badge with its name.
             The automod link opens its pages once the automod port builds them. -->
        <div class="d-flex flex-column">
          <router-link to="/games/new">Add a Game in Sign-up</router-link>
          <a href="/automod/new.php">Add an Automod Game</a>
        </div>
      </v-col>
    </v-row>
  </template>

  <CustomizeDialog v-model="customizing" />
</template>
