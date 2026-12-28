<!-- One automod role's fields (step 10), inside FieldEditor's pop-up next to the role's
     row: what the role is, its side and set, its night action, group, what it learns
     before Day 1, its view, what its death reveals, its attribute, parity and
     promotion. Each option is the catalog's (cassy-shared/automod). The role's own
     problems show under the form as it changes, from the same checks the server runs. -->
<script setup lang="ts">
import type { AmRole } from 'cassy-shared/api'
import {
  ACTIONS,
  ATTRIBUTES,
  CATALOG,
  catalogRole,
  LABELS,
  REVEAL_KINDS,
  SIDES,
  TARGETS,
  templateProblems,
  type RoleKey,
  type TemplateForCheck,
} from 'cassy-shared/automod'
import { computed, type Ref } from 'vue'

const props = defineProps<{
  /** The role being edited (FieldEditor's copy). */
  model: Ref<AmRole>
  /** The template, to check the role in place. */
  template: TemplateForCheck
  /** Its index in the template's roles; null for a new role. */
  index: number | null
}>()

const r = computed(() => props.model.value)
const roleItems = CATALOG.map((c) => ({ value: c.key, title: c.name }))
const sets = computed(() => props.template.playerSets.map((_, i) => ({ value: i + 1, title: `Set ${i + 1}` })))
const actions = [{ value: null, title: 'No night action' }, ...ACTIONS.map((a) => ({ value: a, title: a }))]
const targets = TARGETS.map((t) => ({ value: t, title: LABELS.targets[t] }))
const attributes = [{ value: null, title: 'None' }, ...ATTRIBUTES.map((a) => ({ value: a, title: a }))]
const reveals = REVEAL_KINDS.map((k) => ({ value: k, title: LABELS.reveal[k] }))
const help = computed(() => catalogRole(r.value.role).help)

/** The action; choosing one targets living players unless already set, and no action targets nobody. */
const action = computed({
  get: () => r.value.action,
  set: (a: AmRole['action']) => {
    const m = props.model.value
    m.action = a
    if (a === null) m.targets = 'none'
    else if (m.targets === 'none') m.targets = 'alive'
  },
})

/** The view as one choice: none, or what it shows. */
const viewKind = computed({
  get: () => r.value.view?.show.kind ?? 'none',
  set: (k: string) => {
    const m = props.model.value
    if (k === 'none') m.view = null
    else {
      const hits = m.view?.hits ?? 'all'
      m.view =
        k === 'named'
          ? { hits, show: { kind: 'named', role: 'werewolf' } }
          : k === 'text'
            ? { hits, show: { kind: 'text', text: 'a wolf' } }
            : { hits, show: { kind: k as 'role' | 'side' } }
    }
  },
})
const viewKinds = [
  { value: 'none', title: 'No view' },
  { value: 'role', title: LABELS.viewShow.role },
  { value: 'side', title: LABELS.viewShow.side },
  { value: 'named', title: '"Is it this role?"' },
  { value: 'text', title: '"Is it …?" in my own words' },
]
/** Which roles a view hits: an empty list means any role. */
const viewHits = computed({
  get: () => (r.value.view && r.value.view.hits !== 'all' ? r.value.view.hits : []),
  set: (keys: RoleKey[]) => {
    if (props.model.value.view) props.model.value.view.hits = keys.length ? keys : 'all'
  },
})
const n0Kind = computed({
  get: () => r.value.n0View.kind,
  set: (k: 'none' | 'user_choice' | 'random') =>
    (props.model.value.n0View = k === 'random' ? { kind: 'random', exclude: [] } : { kind: k }),
})
const n0Kinds = [
  { value: 'none', title: LABELS.n0View.none },
  { value: 'user_choice', title: LABELS.n0View.user_choice },
  { value: 'random', title: 'A random N0 view' },
]
const revealKind = computed({
  get: () => r.value.revealAs.kind,
  set: (k: (typeof REVEAL_KINDS)[number]) => (props.model.value.revealAs = k === 'text' ? { kind: 'text', text: '' } : { kind: k }),
})

/** This role's problems, checked in place in the template. */
const problems = computed(() => {
  const roles = [...props.template.roles]
  const at = props.index ?? roles.length
  roles[at] = r.value
  return templateProblems({ ...props.template, roles }).filter((p) => p.role === at)
})
</script>

<template>
  <div class="role-fields">
    <v-select v-model="model.value.role" :items="roleItems" label="Role" />
    <p v-if="help" class="help">{{ help }}</p>
    <div class="d-flex ga-2 align-center">
      <v-btn-toggle v-model="model.value.side" mandatory divided border density="compact" color="primary">
        <v-btn v-for="s in SIDES" :key="s" :value="s" size="small">{{ s }}</v-btn>
      </v-btn-toggle>
      <v-select v-model="model.value.set" :items="sets" label="Drawn from" />
    </div>

    <div class="section">Night action</div>
    <div class="d-flex ga-2">
      <v-select v-model="action" :items="actions" label="Action" />
      <v-select v-if="model.value.action" v-model="model.value.targets" :items="targets" label="Targets" />
    </div>
    <v-text-field
      :model-value="model.value.group ?? ''"
      label="Group (shares orders and a chat room)"
      maxlength="50"
      @update:model-value="(v: string) => (model.value.group = v.trim() ? v : null)"
    />

    <div class="section">Before Day 1</div>
    <v-autocomplete v-model="model.value.n0Knows" :items="roleItems" label="Knows who holds" multiple chips closable-chips />
    <v-select v-model="n0Kind" :items="n0Kinds" label="Night 0 view" />
    <v-autocomplete
      v-if="model.value.n0View.kind === 'random'"
      v-model="model.value.n0View.exclude"
      :items="roleItems"
      label="…but never of"
      multiple
      chips
      closable-chips
    />

    <div class="section">View</div>
    <v-select v-model="viewKind" :items="viewKinds" label="A view tells" />
    <template v-if="model.value.view">
      <v-select
        v-if="model.value.view.show.kind === 'named'"
        v-model="model.value.view.show.role"
        :items="roleItems"
        label="The role asked about"
      />
      <v-text-field
        v-if="model.value.view.show.kind === 'text'"
        v-model="model.value.view.show.text"
        label='"X is …" (or "is not …")'
        maxlength="100"
      />
      <v-autocomplete v-model="viewHits" :items="roleItems" label="Hits (empty: any role)" multiple chips closable-chips />
    </template>

    <div class="section">Death and attributes</div>
    <div class="d-flex ga-2">
      <v-select v-model="revealKind" :items="reveals" label="A death reveals" />
      <v-select v-model="model.value.attribute" :items="attributes" label="Attribute" />
    </div>
    <v-text-field
      v-if="model.value.revealAs.kind === 'text'"
      v-model="model.value.revealAs.text"
      label='"X was …"'
      maxlength="50"
    />
    <v-checkbox v-if="model.value.attribute" v-model="model.value.attributeHidden" label="The player isn't told of the attribute" />
    <v-checkbox v-model="model.value.parity" label="Counts with the wolves for parity" />
    <v-autocomplete v-model="model.value.promoteOnDeathOf" :items="roleItems" label="Takes over when one of these dies" multiple chips closable-chips />
    <v-checkbox
      v-if="model.value.promoteOnDeathOf.length"
      v-model="model.value.keepParityOnPromotion"
      label="Keeps its own parity count when it takes over"
    />

    <v-alert
      v-for="p in problems"
      :key="p.code"
      :type="p.level === 'block' ? 'error' : 'warning'"
      variant="tonal"
      density="compact"
      class="mb-2"
    >{{ p.message }}</v-alert>
  </div>
</template>

<style scoped>
.role-fields {
  max-height: 60vh;
  overflow-y: auto;
  padding-right: 4px;
}
.section {
  font-weight: bold;
  margin: 4px 0 6px;
  border-bottom: 1px solid #ccd;
}
.help {
  font-size: 11px;
  color: #555;
  margin: -6px 0 10px;
}
</style>
