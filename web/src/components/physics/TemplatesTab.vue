<!-- Physics setup, Templates tab: the item templates new items are made from (and exit
     keys name). Add, change (optionally copying the change to the items made from it),
     and delete (its items go too). -->
<script setup lang="ts">
import { addTemplate, deleteTemplate, setTemplate } from 'cassy-shared/client'
import FieldEditor from '@/components/FieldEditor.vue'
import ItemFields, { type ItemFieldsForm } from '@/components/physics/ItemFields.vue'
import { MOBILITY_TEXT, VISIBILITY_TEXT, plural, roomName, type Setup, type Template } from '@/lib/physics'

const props = defineProps<{
  setup: Setup
  game: number
  /** Runs a save and shows its message (useSaveAction). */
  run: (call: () => Promise<unknown>, done: string) => Promise<unknown>
}>()

/** The template editor's form: the shared item fields, and whether its items change too. */
interface TemplateForm extends ItemFieldsForm {
  applyToItems: boolean
}
const BLANK = (): TemplateForm => ({ name: '', description: '', visibility: 'obvious', mobility: 'mobile', room: null, roomAlias: '', roomColor: null, applyToItems: false })
const form = (t: Template): TemplateForm => ({
  name: t.name,
  description: t.description ?? '',
  visibility: t.visibility,
  mobility: t.mobility,
  room: t.roomId,
  roomAlias: t.roomAlias ?? '',
  roomColor: t.roomColor,
  applyToItems: false,
})
const body = (v: TemplateForm) => ({
  name: v.name,
  description: v.description || null,
  visibility: v.visibility,
  mobility: v.mobility,
  room: v.room,
  roomAlias: v.room === null ? null : v.roomAlias.trim() || null,
  roomColor: v.room === null ? null : v.roomColor,
  applyToItems: v.applyToItems,
})
const made = (t: Template) => props.setup.items.filter((i) => i.templateId === t.id)
const keyOf = (t: Template) => props.setup.exits.filter((e) => e.keyTemplateId === t.id)
const named = (v: TemplateForm) => v.name.trim() !== ''

const add = (v: TemplateForm) => props.run(() => addTemplate(props.game, body(v)), `Added the template ${v.name}.`)
const save = (t: Template, v: TemplateForm) =>
  props.run(() => setTemplate(props.game, t.id, body(v)), `Saved the template ${v.name}${v.applyToItems ? ' and its items' : ''}.`)
const remove = (t: Template) => props.run(() => deleteTemplate(props.game, t.id), `Deleted the template ${t.name} and its items.`)
</script>

<template>
  <div v-if="setup.settings.open" class="tools">
    <FieldEditor what="a new template" title="Add an Item Template" :value="BLANK()" ok-text="Add" :valid="named" width="440" @save="add">
      <template #activator="{ props: menu }"><v-btn v-bind="menu" variant="flat" color="primary" size="small">Add a Template</v-btn></template>
      <template #default="{ model }"><ItemFields v-model="model.value" :setup="setup" /></template>
    </FieldEditor>
  </div>

  <table class="phys">
    <thead>
      <tr>
        <th>Template</th>
        <th>Shows</th>
        <th>Moves</th>
        <th>Chat room</th>
        <th>Used by</th>
        <th class="act" />
      </tr>
    </thead>
    <tbody>
      <tr v-for="t in setup.templates" :key="t.id">
        <td>
          <b>{{ t.name }}</b>
          <div class="desc note" v-html="t.description ?? ''" />
        </td>
        <td>{{ VISIBILITY_TEXT[t.visibility] }}</td>
        <td>{{ MOBILITY_TEXT[t.mobility] }}</td>
        <td>{{ roomName(setup, t.roomId) }}</td>
        <td>
          {{ plural(made(t).length, 'item') }}
          <div v-if="keyOf(t).length" class="note">Key to {{ keyOf(t).map((e) => e.name).join(', ') }}</div>
        </td>
        <td class="act">
          <template v-if="setup.settings.open">
            <FieldEditor :what="`the template ${t.name}`" :value="form(t)" :valid="named" width="440" location="bottom end" @save="(v) => save(t, v)">
              <template #default="{ model }">
                <ItemFields v-model="model.value" :setup="setup" />
                <v-checkbox v-model="model.value.applyToItems" :label="`Change its ${plural(made(t).length, 'item')} too`" :disabled="!made(t).length" />
              </template>
            </FieldEditor>
            <FieldEditor :what="`delete the template ${t.name}`" :title="`Delete the template ${t.name}?`" :value="null" ok-text="Delete" ok-color="error" allow-pristine width="320" location="bottom end" @save="remove(t)">
              <template #activator="{ props: menu }"><v-btn v-bind="menu" icon="$delete" size="x-small" density="compact" variant="text" :aria-label="`Delete the template ${t.name}`" :title="`Delete the template ${t.name}`" /></template>
              <p class="mb-2">
                Its {{ plural(made(t).length, 'item') }} go too<template v-if="keyOf(t).length">, and {{ keyOf(t).map((e) => e.name).join(', ') }} no longer need a key</template>.
              </p>
            </FieldEditor>
          </template>
        </td>
      </tr>
    </tbody>
  </table>
  <p v-if="!setup.templates.length" class="mt-2">No templates yet. Adding an item without one makes one.</p>
</template>
