<!-- Physics setup, Exits tab: each exit with the ways it leads (from one place to
     another; at most one way from each place), the key a player must hold to pass, the
     text shown when passing, and a moderator's note. Add, change, delete, and "an exit
     between every pair of places". -->
<script setup lang="ts">
import { addExit, deleteExit, makeAllExits, setExit } from 'cassy-shared/client'
import FieldEditor from '@/components/FieldEditor.vue'
import ExitFields, { type ExitForm } from '@/components/physics/ExitFields.vue'
import { locationName, plural, type Exit, type Setup } from '@/lib/physics'

const props = defineProps<{
  setup: Setup
  game: number
  /** Runs a save and shows its message (useSaveAction). */
  run: (call: () => Promise<unknown>, done: string) => Promise<unknown>
}>()

const BLANK = (): ExitForm => ({ name: '', travelText: '', comment: '', key: null, links: [{ from: null, to: null }] })
const form = (e: Exit): ExitForm => ({
  name: e.name,
  travelText: e.travelText ?? '',
  comment: e.comment ?? '',
  key: e.keyTemplateId,
  links: e.links.map((k) => ({ ...k })),
})
/** The form as the API's body. */
const body = (v: ExitForm) => ({
  name: v.name,
  travelText: v.travelText || null,
  comment: v.comment || null,
  key: v.key,
  links: v.links.filter((k) => k.from !== null && k.to !== null) as { from: number; to: number }[],
})
/** A name, and no place with two ways out of it. */
function valid(v: ExitForm) {
  const froms = v.links.filter((k) => k.from !== null).map((k) => k.from)
  return v.name.trim() !== '' && new Set(froms).size === froms.length
}

const keyName = (id: number | null) => (id === null ? null : (props.setup.templates.find((t) => t.id === id)?.name ?? 'an item'))

const add = (v: ExitForm) => props.run(() => addExit(props.game, body(v)), `Added the exit ${v.name}.`)
const save = (e: Exit, v: ExitForm) => props.run(() => setExit(props.game, e.id, body(v)), `Saved the exit ${v.name}.`)
const remove = (e: Exit) => props.run(() => deleteExit(props.game, e.id), `Deleted the exit ${e.name}.`)
const all = () => props.run(() => makeAllExits(props.game), 'Added the missing exits between every pair of places.')
</script>

<template>
  <div v-if="setup.settings.open" class="tools">
    <FieldEditor what="a new exit" title="Add an Exit" :value="BLANK()" ok-text="Add" :valid="valid" width="460" @save="add">
      <template #activator="{ props: menu }"><v-btn v-bind="menu" variant="flat" color="primary" size="small">Add an Exit</v-btn></template>
      <template #default="{ model }"><ExitFields v-model="model.value" :setup="setup" /></template>
    </FieldEditor>
    <FieldEditor what="exits between every pair" title="An exit between every pair of places" :value="null" ok-text="Add Exits" allow-pristine width="360" @save="all">
      <template #activator="{ props: menu }"><v-btn v-bind="menu" size="small" variant="outlined">Exits between every pair of places</v-btn></template>
      <p class="mb-2">From every place to every other, each named after where it leads. Exits that already exist are skipped.</p>
    </FieldEditor>
  </div>

  <table class="phys">
    <thead>
      <tr>
        <th>Exit</th>
        <th>Leads</th>
        <th>Key</th>
        <th>Travel text</th>
        <th class="act" />
      </tr>
    </thead>
    <tbody>
      <tr v-for="e in setup.exits" :key="e.id">
        <td>
          <b>{{ e.name }}</b>
          <div v-if="e.comment" class="note">Note: <span v-html="e.comment" /></div>
        </td>
        <td>
          <div v-for="k in e.links" :key="k.from">{{ locationName(setup, k.from) }} → {{ locationName(setup, k.to) }}</div>
          <span v-if="!e.links.length" class="note">nowhere yet</span>
        </td>
        <td>{{ keyName(e.keyTemplateId) ?? '—' }}</td>
        <td class="desc" v-html="e.travelText ?? ''" />
        <td class="act">
          <template v-if="setup.settings.open">
            <FieldEditor :what="`the exit ${e.name}`" :value="form(e)" :valid="valid" width="460" location="bottom end" @save="(v) => save(e, v)">
              <template #default="{ model }"><ExitFields v-model="model.value" :setup="setup" /></template>
            </FieldEditor>
            <FieldEditor :what="`delete the exit ${e.name}`" :title="`Delete the exit ${e.name}?`" :value="null" ok-text="Delete" ok-color="error" allow-pristine width="300" location="bottom end" @save="remove(e)">
              <template #activator="{ props: menu }"><v-btn v-bind="menu" icon="$delete" size="x-small" density="compact" variant="text" :aria-label="`Delete the exit ${e.name}`" :title="`Delete the exit ${e.name}`" /></template>
              <p class="mb-2">{{ plural(e.links.length, 'way') }} through it go too.</p>
            </FieldEditor>
          </template>
        </td>
      </tr>
    </tbody>
  </table>
  <p v-if="!setup.exits.length" class="mt-2">No exits yet.</p>
</template>
