<!-- Physics setup, Locations tab: each place with its description, its chat room, a
     sub-thread it puts players into, the ways out, who is there and what lies there.
     Add, change (one editor per place) and delete. -->
<script setup lang="ts">
import { addLocation, deleteLocation, setLocation } from 'cassy-shared/client'
import FieldEditor from '@/components/FieldEditor.vue'
import LocationFields, { type LocForm } from '@/components/physics/LocationFields.vue'
import { locationName, plural, roomName, seatName, type Location, type Setup } from '@/lib/physics'

const props = defineProps<{
  setup: Setup
  game: number
  /** Runs a save and shows its message (useSaveAction). */
  run: (call: () => Promise<unknown>, done: string) => Promise<unknown>
}>()

const BLANK: LocForm = { name: '', description: '', comment: '', room: null, subgame: null }
const form = (l: Location): LocForm => ({ name: l.name, description: l.description ?? '', comment: l.comment ?? '', room: l.roomId, subgame: l.subgameId })
/** Only the fields that changed, blanks as null. */
function changes(v: LocForm, before: LocForm) {
  const out: Record<string, unknown> = {}
  for (const k of Object.keys(v) as (keyof LocForm)[]) {
    if (v[k] === before[k]) continue
    out[k] = v[k] === '' && k !== 'name' ? null : v[k]
  }
  return out
}

const waysOut = (l: Location) =>
  props.setup.exits.flatMap((e) => e.links.filter((k) => k.from === l.id).map((k) => `${e.name} → ${locationName(props.setup, k.to)}`))
const here = (l: Location) => props.setup.seats.filter((s) => s.locId === l.id)
const lying = (l: Location) => props.setup.items.filter((i) => i.locId === l.id)
const subgameTitle = (id: number | null) => (id === null ? null : (props.setup.subthreads.find((t) => t.id === id)?.title ?? 'a sub-thread'))

const add = (v: LocForm) =>
  props.run(
    () => addLocation(props.game, { name: v.name, description: v.description || null, comment: v.comment || null, room: v.room, subgame: v.subgame }),
    `Added ${v.name}.`,
  )
const save = (l: Location, v: LocForm) => props.run(() => setLocation(props.game, l.id, changes(v, form(l))), `Saved ${v.name}.`)
const remove = (l: Location) => props.run(() => deleteLocation(props.game, l.id), `Deleted ${l.name}.`)
const named = (v: LocForm) => v.name.trim() !== ''
</script>

<template>
  <div v-if="setup.settings.open" class="tools">
    <FieldEditor what="a new location" title="Add a Location" :value="{ ...BLANK }" ok-text="Add" :valid="named" width="420" @save="add">
      <template #activator="{ props: menu }"><v-btn v-bind="menu" variant="flat" color="primary" size="small">Add a Location</v-btn></template>
      <template #default="{ model }"><LocationFields v-model="model.value" :setup="setup" /></template>
    </FieldEditor>
  </div>

  <table class="phys">
    <thead>
      <tr>
        <th>Location</th>
        <th>Description</th>
        <th>Chat room</th>
        <th>Ways out</th>
        <th>Here now</th>
        <th class="act" />
      </tr>
    </thead>
    <tbody>
      <tr v-for="l in setup.locations" :key="l.id">
        <td>
          <b>{{ l.name }}</b>
          <div v-if="l.subgameId" class="note">Joins {{ subgameTitle(l.subgameId) }}</div>
          <div v-if="l.comment" class="note">Note: <span v-html="l.comment" /></div>
        </td>
        <td class="desc" v-html="l.description ?? ''" />
        <td>{{ roomName(setup, l.roomId) }}</td>
        <td>
          <div v-for="w in waysOut(l)" :key="w">{{ w }}</div>
          <span v-if="!waysOut(l).length" class="note">none</span>
        </td>
        <td>
          <div v-if="here(l).length">{{ here(l).map(seatName).join(', ') }}</div>
          <div v-if="lying(l).length" class="note">{{ plural(lying(l).length, 'item') }}: {{ lying(l).map((i) => i.name).join(', ') }}</div>
          <span v-if="!here(l).length && !lying(l).length" class="note">nobody</span>
        </td>
        <td class="act">
          <template v-if="setup.settings.open">
            <FieldEditor :what="l.name" :value="form(l)" :valid="named" width="420" location="bottom end" @save="(v) => save(l, v)">
              <template #default="{ model }"><LocationFields v-model="model.value" :setup="setup" editing /></template>
            </FieldEditor>
            <FieldEditor :what="`delete ${l.name}`" :title="`Delete ${l.name}?`" :value="null" ok-text="Delete" ok-color="error" allow-pristine width="320" location="bottom end" @save="remove(l)">
              <template #activator="{ props: menu }"><v-btn v-bind="menu" icon="$delete" size="x-small" density="compact" variant="text" :aria-label="`Delete ${l.name}`" :title="`Delete ${l.name}`" /></template>
              <p class="mb-2">Its exits' links go too, and items lying here belong to nobody. If a player stands here, move them first.</p>
            </FieldEditor>
          </template>
        </td>
      </tr>
    </tbody>
  </table>
  <p v-if="!setup.locations.length" class="mt-2">No locations yet. Add one, or copy or import a setup on the Settings tab.</p>
</template>
