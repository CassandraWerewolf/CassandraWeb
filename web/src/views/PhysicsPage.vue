<!-- Physics setup (step 7.6; the old configure_physics.php, "Cassandra Physics System -
     Configuration"): a game's world of locations, exits, item templates and items, and
     where each player stands. The old page's tabs, each one classic table; every change
     opens next to what it changes (FieldEditor) and sends only what changed (the 5.7
     endpoints under /api/games/:id/physics). The game's moderators change it while the
     game is in Sign-up or In Progress; its editors can read it any time.
     Not every game uses physics: as on the old site there is no switch, a game uses it once
     it has a setup. Until then the page offers only what starts one (Locations, Settings). -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { physicsSetup } from 'cassy-shared/client'
import { keys } from 'cassy-shared/queries'
import { computed, ref, watchEffect } from 'vue'
import LoadState from '@/components/LoadState.vue'
import ExitsTab from '@/components/physics/ExitsTab.vue'
import ItemsTab from '@/components/physics/ItemsTab.vue'
import LocationsTab from '@/components/physics/LocationsTab.vue'
import OrdersListTab from '@/components/physics/OrdersListTab.vue'
import PlayersTab from '@/components/physics/PlayersTab.vue'
import SettingsTab from '@/components/physics/SettingsTab.vue'
import TemplatesTab from '@/components/physics/TemplatesTab.vue'
import { useSaveAction } from '@/composables/useSaveAction'
import { useThreadGame } from '@/composables/useThreadGame'
import { physicsInUse, plural } from '@/lib/physics'

const { thread, gameId, game, error: gameError } = useThreadGame()
const id = computed(() => gameId.value ?? 0)
const setupKey = computed(() => keys.game(id.value, 'physics'))
const setupQ = useQuery(() => ({ key: setupKey.value, query: () => physicsSetup(id.value), enabled: gameId.value !== null }))
const setup = computed(() => setupQ.data.value)
const saver = useSaveAction(() => [setupKey.value])

/** The old page's tabs, Players first (its default), and the players' orders. */
const TABS = ['Players', 'Locations', 'Exits', 'Items', 'Templates', 'Orders', 'Settings'] as const
type Tab = (typeof TABS)[number]
/** The game uses physics once anything is set up. */
const inUse = computed(() => !!setup.value && physicsInUse(setup.value))
/** Without a setup: only the tabs that start one. */
const tabs = computed<readonly Tab[]>(() => (inUse.value ? TABS : ['Locations', 'Settings']))
const tab = ref<Tab>('Players')
// A tab that isn't offered gives way to the first one, and stays picked once the rest appear:
// adding a game's first location keeps you on Locations.
watchEffect(() => {
  if (!tabs.value.includes(tab.value)) tab.value = tabs.value[0]!
})
/** Each tab's count, beside its name. */
const counts = computed(() => {
  const s = setup.value
  if (!s) return {}
  return { Players: s.seats.length, Locations: s.locations.length, Exits: s.exits.length, Items: s.items.length, Templates: s.templates.length } as Record<string, number>
})
</script>

<template>
  <LoadState v-if="!game" :ready="false" :error="gameError" />
  <div v-else class="physics-page">
    <h1 class="mb-1">Physics Setup for {{ game.title }}</h1>
    <p class="mb-3">
      <router-link :to="`/game/${thread}`">Go to Game Page</router-link> ·
      <router-link :to="`/game/${thread}/chat`">Go to Chat Page</router-link> ·
      <router-link :to="`/game/${thread}/chat/setup`">Chat Setup</router-link> ·
      <router-link to="/help/physics">Physics Guide</router-link>
    </p>

    <LoadState v-if="!setup" :ready="false" :error="setupQ.error.value" />
    <template v-else>
      <p v-if="!inUse && !setup.settings.open">This game doesn't use physics.</p>
      <template v-else>
      <p v-if="!inUse" class="mb-2">
        This game doesn't use physics yet. It does once it has a setup: add its first location, or copy or import a whole setup on the Settings tab.
      </p>
      <p v-if="!setup.settings.open" class="closed mb-2">
        You can read this setup, but only the game's moderators can change it, while the game is in Sign-up or In Progress.
      </p>
      <div class="tabs" role="tablist">
        <span v-for="t in tabs" :key="t" role="tab" :class="{ on: tab === t }" :aria-selected="tab === t" @click="tab = t">
          {{ t }}<template v-if="counts[t] !== undefined"> ({{ counts[t] }})</template>
        </span>
      </div>
      <div class="tab-body">
        <PlayersTab v-if="tab === 'Players'" :setup="setup" :game="id" :run="saver.run" />
        <LocationsTab v-else-if="tab === 'Locations'" :setup="setup" :game="id" :run="saver.run" />
        <ExitsTab v-else-if="tab === 'Exits'" :setup="setup" :game="id" :run="saver.run" />
        <ItemsTab v-else-if="tab === 'Items'" :setup="setup" :game="id" :run="saver.run" />
        <TemplatesTab v-else-if="tab === 'Templates'" :setup="setup" :game="id" :run="saver.run" />
        <OrdersListTab v-else-if="tab === 'Orders'" :game="id" />
        <SettingsTab v-else :setup="setup" :game="id" :run="saver.run" />
      </div>
      <p v-if="inUse" class="note mt-2">
        {{ plural(setup.locations.length, 'location') }}, {{ plural(setup.exits.length, 'exit') }}, {{ plural(setup.items.length, 'item') }}.
        Placing a player or giving an item opens or closes its chat room, with Cassandra's notice.
      </p>
      </template>
    </template>
  </div>

  <v-snackbar
    :model-value="saver.notice.value !== null"
    :color="saver.notice.value?.error ? 'error' : undefined"
    timeout="5000"
    @update:model-value="(v: boolean) => !v && (saver.notice.value = null)"
  >
    {{ saver.notice.value?.text }}
  </v-snackbar>
</template>

<style>
/* Shared by the tabs (components/physics/): one classic table each. */
.physics-page .tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  margin-bottom: 6px;
}
.physics-page .tabs span {
  background: #d1d1e1;
  border: 1px solid #8888ff;
  padding: 2px 6px;
  cursor: pointer;
}
.physics-page .tabs span.on {
  background: #fff;
  font-weight: bold;
}
.physics-page .tools {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 6px;
}
.physics-page table.phys {
  border-collapse: collapse;
  width: 100%;
}
.physics-page table.phys th {
  background: #d1d1e1;
  border: 1px solid #8888ff;
  padding: 2px 5px;
  text-align: left;
  font-weight: bold;
}
.physics-page table.phys td {
  border-bottom: 1px solid #ddd;
  padding: 2px 5px;
  vertical-align: top;
}
.physics-page table.phys td.act {
  white-space: nowrap;
  width: 1%;
}
.physics-page table.phys td.act > * + * {
  margin-left: 4px;
}
.physics-page table.phys .dead {
  color: #888;
}
.physics-page .note {
  color: #666;
  font-size: 12px;
}
.physics-page .closed {
  color: #a00;
}
.physics-page .desc p {
  margin: 0;
}
.physics-page .swatch {
  display: inline-block;
  width: 10px;
  height: 10px;
  border: 1px solid #888;
  margin-right: 3px;
}
.physics-page .v-btn--icon {
  vertical-align: baseline;
}
</style>
