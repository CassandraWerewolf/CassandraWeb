<!-- Physics setup, Players tab: where each seat stands, its items, its moves and limits,
     and the room its physics messages go to (its mod chat). One editor per seat. -->
<script setup lang="ts">
import { setSeatPhysics } from 'cassy-shared/client'
import FieldEditor from '@/components/FieldEditor.vue'
import { locationName, roomName, seatName, type Seat, type Setup } from '@/lib/physics'

const props = defineProps<{
  setup: Setup
  game: number
  /** Runs a save and shows its message (useSaveAction). */
  run: (call: () => Promise<unknown>, done: string) => Promise<unknown>
}>()

/** The seat editor's form. */
interface SeatForm {
  location: number | null
  moves: number
  moveLimit: number | null
  itemLimit: number | null
  modChat: number | null
}
const form = (s: Seat): SeatForm => ({ location: s.locId, moves: s.moves, moveLimit: s.moveLimit, itemLimit: s.itemLimit, modChat: s.modChatId })
const held = (s: Seat) => props.setup.items.filter((i) => i.seatId === s.id)
const limitText = (own: number | null, game: number | null) => (own !== null ? String(own) : game === null ? 'none' : `game's (${game})`)
const numberOrNull = (v: unknown) => (v === '' || v === null || v === undefined ? null : Number(v))

function save(s: Seat, v: SeatForm) {
  const before = form(s)
  const changed = Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== before[k as keyof SeatForm]))
  const where = v.location !== before.location ? ` Moved to ${locationName(props.setup, v.location)}.` : ''
  return props.run(() => setSeatPhysics(props.game, s.id, changed), `Saved ${seatName(s)}.${where}`)
}
const locations = () => [{ value: null, title: 'Nowhere' }, ...props.setup.locations.map((l) => ({ value: l.id, title: l.name }))]
const rooms = () => [{ value: null, title: 'None' }, ...props.setup.rooms.map((r) => ({ value: r.id, title: r.name ?? 'Unnamed room' }))]
</script>

<template>
  <table class="phys">
    <thead>
      <tr>
        <th>Player</th>
        <th>Location</th>
        <th>Holding</th>
        <th>Moves used</th>
        <th>Move limit</th>
        <th>Item limit</th>
        <th>Physics messages to</th>
        <th class="act" />
      </tr>
    </thead>
    <tbody>
      <tr v-for="s in setup.seats" :key="s.id" :class="{ dead: s.dead }">
        <td>{{ seatName(s) }}<span v-if="s.dead" class="note"> dead</span></td>
        <td>{{ locationName(setup, s.locId) }}</td>
        <td>{{ held(s).map((i) => i.name).join(', ') || '—' }}</td>
        <td>{{ s.moves }}</td>
        <td>{{ limitText(s.moveLimit, setup.settings.moveLimit) }}</td>
        <td>{{ limitText(s.itemLimit, setup.settings.itemLimit) }}</td>
        <td>{{ roomName(setup, s.modChatId) }}</td>
        <td class="act">
          <FieldEditor v-if="setup.settings.open" :what="seatName(s)" :value="form(s)" width="340" location="bottom end" @save="(v) => save(s, v)">
            <template #default="{ model }">
              <v-select v-model="model.value.location" :items="locations()" label="Location" />
              <p class="text-caption mb-2">Moving a player opens and closes the location's chat room, with Cassandra's notice in it.</p>
              <div class="d-flex ga-2">
                <v-text-field :model-value="model.value.moves" type="number" min="0" label="Moves used" @update:model-value="(x) => (model.value.moves = Number(x) || 0)" />
                <v-text-field :model-value="model.value.moveLimit ?? ''" type="number" min="0" label="Move limit" placeholder="game's" persistent-placeholder @update:model-value="(x) => (model.value.moveLimit = numberOrNull(x))" />
                <v-text-field :model-value="model.value.itemLimit ?? ''" type="number" min="0" label="Item limit" placeholder="game's" persistent-placeholder @update:model-value="(x) => (model.value.itemLimit = numberOrNull(x))" />
              </div>
              <v-select v-model="model.value.modChat" :items="rooms()" label="Physics messages to (their mod chat)" />
            </template>
          </FieldEditor>
        </td>
      </tr>
    </tbody>
  </table>
  <p v-if="!setup.seats.length" class="mt-2">This game has no players yet.</p>
</template>
