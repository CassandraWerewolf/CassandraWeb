<!-- Physics setup, Items tab: each item, its template, who holds it (a player, a
     moderator or a place), how it shows and moves, and the chat room its holder joins.
     Add, change (giving it to someone else opens and closes rooms, with Cassandra's
     notices) and delete. -->
<script setup lang="ts">
import { addItem, deleteItem, setItem } from 'cassy-shared/client'
import FieldEditor from '@/components/FieldEditor.vue'
import ItemFields, { type ItemFieldsForm } from '@/components/physics/ItemFields.vue'
import { MOBILITY_TEXT, VISIBILITY_TEXT, holderChoices, holderText, holderValue, ownerOf, roomName, type Item, type Setup } from '@/lib/physics'

const props = defineProps<{
  setup: Setup
  game: number
  /** Runs a save and shows its message (useSaveAction). */
  run: (call: () => Promise<unknown>, done: string) => Promise<unknown>
}>()

/** The item editor's form: the shared fields, its template and its holder ("seat:12", "user:40", "location:3" or ""). */
interface ItemForm extends ItemFieldsForm {
  template: number | null
  holder: string
}
const BLANK = (): ItemForm => ({ name: '', description: '', visibility: 'obvious', mobility: 'mobile', room: null, roomAlias: '', roomColor: null, template: null, holder: '' })
const form = (i: Item): ItemForm => ({
  name: i.name,
  description: i.description ?? '',
  visibility: i.visibility,
  mobility: i.mobility,
  room: i.roomId,
  roomAlias: i.roomAlias ?? '',
  roomColor: i.roomColor,
  template: i.templateId,
  holder: holderValue(i),
})
/** The form as the API's body: everything (add), or only what changed (change). */
function body(v: ItemForm, before?: ItemForm): Record<string, unknown> {
  const all: Record<string, unknown> = {
    name: v.name,
    description: v.description || null,
    visibility: v.visibility,
    mobility: v.mobility,
    room: v.room,
    roomAlias: v.room === null ? null : v.roomAlias.trim() || null,
    roomColor: v.room === null ? null : v.roomColor,
    template: v.template,
    owner: ownerOf(v.holder),
  }
  if (!before) return all
  const old = body(before)
  return Object.fromEntries(Object.entries(all).filter(([k, x]) => JSON.stringify(x) !== JSON.stringify(old[k])))
}
const templateName = (id: number | null) => (id === null ? '—' : (props.setup.templates.find((t) => t.id === id)?.name ?? '—'))
const templates = () => [{ value: null, title: 'None (make one from this item)' }, ...props.setup.templates.map((t) => ({ value: t.id, title: t.name }))]
const named = (v: ItemForm) => v.name.trim() !== ''

const add = (v: ItemForm) => props.run(() => addItem(props.game, body(v)), `Added ${v.name}.`)
function save(i: Item, v: ItemForm) {
  const before = form(i)
  const moved = v.holder !== before.holder ? ` It now belongs to ${holderText({ ...i, ...holderIds(v.holder) }, props.setup)}.` : ''
  return props.run(() => setItem(props.game, i.id, body(v, before)), `Saved ${v.name}.${moved}`)
}
const remove = (i: Item) => props.run(() => deleteItem(props.game, i.id), `Deleted ${i.name}.`)
/** A holder value as the setup's three columns. */
function holderIds(v: string): Pick<Item, 'seatId' | 'userId' | 'locId'> {
  const o = ownerOf(v)
  return { seatId: o && 'seat' in o ? o.seat : null, userId: o && 'user' in o ? o.user : null, locId: o && 'location' in o ? o.location : null }
}
</script>

<template>
  <div v-if="setup.settings.open" class="tools">
    <FieldEditor what="a new item" title="Add an Item" :value="BLANK()" ok-text="Add" :valid="named" width="440" @save="add">
      <template #activator="{ props: menu }"><v-btn v-bind="menu" variant="flat" color="primary" size="small">Add an Item</v-btn></template>
      <template #default="{ model }">
        <v-select v-model="model.value.template" :items="templates()" label="Template" />
        <v-select v-model="model.value.holder" :items="holderChoices(setup)" label="Held by" />
        <ItemFields v-model="model.value" :setup="setup" />
      </template>
    </FieldEditor>
  </div>

  <table class="phys">
    <thead>
      <tr>
        <th>Item</th>
        <th>Held by</th>
        <th>Shows</th>
        <th>Moves</th>
        <th>Chat room</th>
        <th>Template</th>
        <th class="act" />
      </tr>
    </thead>
    <tbody>
      <tr v-for="i in setup.items" :key="i.id">
        <td>
          <b>{{ i.name }}</b>
          <div class="desc note" v-html="i.description ?? ''" />
        </td>
        <td>{{ holderText(i, setup) }}</td>
        <td>{{ VISIBILITY_TEXT[i.visibility] }}</td>
        <td>{{ MOBILITY_TEXT[i.mobility] }}</td>
        <td>
          {{ roomName(setup, i.roomId) }}
          <div v-if="i.roomId && (i.roomAlias || i.roomColor)" class="note">
            as <span v-if="i.roomColor" class="swatch" :style="{ background: i.roomColor }" />{{ i.roomAlias ?? 'their own name' }}
          </div>
        </td>
        <td>{{ templateName(i.templateId) }}</td>
        <td class="act">
          <template v-if="setup.settings.open">
            <FieldEditor :what="i.name" :value="form(i)" :valid="named" width="440" location="bottom end" @save="(v) => save(i, v)">
              <template #default="{ model }">
                <v-select v-model="model.value.holder" :items="holderChoices(setup)" label="Held by" />
                <p class="text-caption mb-2">Giving it to someone else moves its chat room to them, with Cassandra's notices.</p>
                <ItemFields v-model="model.value" :setup="setup" />
              </template>
            </FieldEditor>
            <FieldEditor :what="`delete ${i.name}`" :title="`Delete ${i.name}?`" :value="null" ok-text="Delete" ok-color="error" allow-pristine width="300" location="bottom end" @save="remove(i)">
              <template #activator="{ props: menu }"><v-btn v-bind="menu" icon="$delete" size="x-small" density="compact" variant="text" :aria-label="`Delete ${i.name}`" :title="`Delete ${i.name}`" /></template>
              <p class="mb-2">Its holder leaves its chat room.</p>
            </FieldEditor>
          </template>
        </td>
      </tr>
    </tbody>
  </table>
  <p v-if="!setup.items.length" class="mt-2">No items yet.</p>
</template>
