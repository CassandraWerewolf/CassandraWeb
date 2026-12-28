<!-- One automod template (/automod/template/:id, step 10; the old automod/template.php
     with edit_functions.php, copy_template.php, copy_role.php, change_mode.php and
     delete.php). Everyone logged in reads it; its owner or a level 1 admin changes it,
     in Edit mode only (the server says what you may do: `can`).
     - Settings, each with a pencil that opens its editor beside it.
     - The mode, with the moves allowed now, and the template's problems: "must fix"
       ones keep it in Edit; "worth checking" ones are advice. The same checks the
       server runs (cassy-shared/automod templateProblems).
     - The roles, one row each, with an editor beside the row, copy and delete.
     - The rule set (BBCode) beside a preview with sample deadlines filled in.
     - Copy, download as JSON, delete; the games played with it. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { AmRole, AmTemplate } from 'cassy-shared/api'
import { mdiContentCopy } from '@mdi/js'
import {
  catalogRole,
  fillRuleset,
  formatPlayerSets,
  LABELS,
  newRole,
  parsePlayerSets,
  PRIEST_TYPES,
  templateProblems,
  type TemplateMode,
} from 'cassy-shared/automod'
import {
  amRoleAdd,
  amRoleCopy,
  amRoleDelete,
  amRoleSet,
  amTemplate,
  amTemplateCopy,
  amTemplateDelete,
  amTemplateExport,
  amTemplateSetInfo,
  amTemplateSetMode,
  amTemplateSetRuleset,
} from 'cassy-shared/client'
import { computed, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import BbcodePreview from '@/components/BbcodePreview.vue'
import FieldEditor from '@/components/FieldEditor.vue'
import LoadState from '@/components/LoadState.vue'
import RoleFields from '@/components/automod/RoleFields.vue'
import { useSaveAction } from '@/composables/useSaveAction'
import {
  actionText,
  attributeText,
  n0Text,
  PLACEHOLDERS,
  PREVIEW_VALUES,
  promotionText,
  revealText,
  amLinks,
  viewText,
} from '@/lib/automod'
import { playerUrl } from '@/lib/game'

const route = useRoute()
const router = useRouter()
const links = amLinks
const id = computed(() => Number(route.params.id))
const q = useQuery({ key: () => ['automod', 'template', id.value], query: () => amTemplate(id.value) })
const t = computed(() => q.data.value)
watchEffect(() => (document.title = t.value ? `Automod: ${t.value.name}` : 'Automod Template'))
const saver = useSaveAction(() => [['automod']])

const problems = computed(() => (t.value ? templateProblems(t.value) : []))
/** The messages of one level, each once (two masons share "put them in a group"). */
const messages = (level: 'block' | 'warn') => [...new Set(problems.value.filter((p) => p.level === level).map((p) => p.message))]
const blocks = computed(() => messages('block'))
const warns = computed(() => messages('warn'))
/** Each role's worst problem, by its row. */
const roleMark = computed(() => {
  const marks = new Map<number, { level: 'block' | 'warn'; text: string[] }>()
  for (const p of problems.value) {
    if (p.role === undefined) continue
    const m = marks.get(p.role) ?? { level: p.level, text: [] }
    if (p.level === 'block') m.level = 'block'
    m.text.push(p.message)
    marks.set(p.role, m)
  }
  return marks
})

// ---- Settings ----
type Info = Parameters<typeof amTemplateSetInfo>[1]
const setInfo = (change: Info, done = 'Saved.') => saver.run(() => amTemplateSetInfo(id.value, change), done)
const priests = PRIEST_TYPES.map((p) => ({ value: p, title: LABELS.priest[p] }))
const yesNo = (b: boolean) => (b ? 'Yes' : 'No')

// ---- Mode ----
const setMode = (mode: TemplateMode) => saver.run(() => amTemplateSetMode(id.value, mode), `Moved to ${mode}.`)
/** What the mode line says when no move is offered from Edit. */
const modeNote = computed(() => {
  const tt = t.value
  if (!tt || tt.mode !== 'Edit' || tt.can.modes.includes('Test')) return ''
  if (blocks.value.length) return 'Fix the problems marked "must fix" before it can leave Edit mode.'
  return 'Ready: an admin moves it to Test for a trial game, then it can go Active.'
})

// ---- Roles ----
/** Just the role's own fields (the answer's rows also carry id and usedByGames). */
function plain(r: AmTemplate['roles'][number]): AmRole {
  const { id: _id, usedByGames: _used, ...role } = r
  return role
}
const saveRole = (r: AmTemplate['roles'][number], changed: AmRole) =>
  saver.run(() => amRoleSet(id.value, r.id, changed), `${catalogRole(changed.role).name} saved.`)
const addRole = (role: AmRole) => saver.run(() => amRoleAdd(id.value, role), `${catalogRole(role.role).name} added.`)
const copyRole = (r: AmTemplate['roles'][number]) => saver.run(() => amRoleCopy(id.value, r.id), `${catalogRole(r.role).name} copied.`)
const deleteRole = (r: AmTemplate['roles'][number]) => saver.run(() => amRoleDelete(id.value, r.id), `${catalogRole(r.role).name} deleted.`)
const sortedRoles = computed(() => (t.value ? t.value.roles.map((r, i) => ({ r, i })).sort((a, b) => a.r.set - b.r.set) : []))

// ---- Rule set ----
const draft = ref('')
watch(
  () => t.value?.ruleset,
  (r) => (draft.value = r ?? ''),
  { immediate: true },
)
const changed = computed(() => !!t.value && draft.value !== t.value.ruleset)
const preview = computed(() => fillRuleset(draft.value, PREVIEW_VALUES))
const saveRuleset = () => saver.run(() => amTemplateSetRuleset(id.value, draft.value), 'Rule set saved.')

// ---- The template ----
async function copyTemplate() {
  let newId = 0
  await saver.run(async () => (newId = (await amTemplateCopy(id.value)).id), 'Copied: the copy is yours, in Edit mode.')
  if (newId) await router.push(links.template(newId))
}
async function download() {
  await saver.run(async () => {
    const doc = await amTemplateExport(id.value)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 1)], { type: 'application/json' }))
    link.download = `automod-template-${id.value}.json`
    link.click()
    URL.revokeObjectURL(link.href)
  }, 'Downloaded.')
}
async function deleteTemplate() {
  let gone = false
  await saver.run(async () => {
    await amTemplateDelete(id.value)
    gone = true
  }, 'Template deleted.')
  if (gone) await router.push(links.list)
}
</script>

<template>
  <p class="mb-1"><router-link :to="links.list">Automod Templates</router-link></p>
  <LoadState :ready="!!t" :error="q.error.value" />
  <template v-if="t">
    <h1 class="mb-1">{{ t.name }}</h1>
    <p class="mb-3">
      By <router-link :to="playerUrl(t.ownerName)">{{ t.ownerName }}</router-link>.
      <span v-if="!t.can.edit && t.mode !== 'Edit'">Read only: it can be changed only in Edit mode.</span>
      <span v-else-if="!t.can.edit">Read only: only its owner or an admin changes it.</span>
    </p>

    <!-- The mode and the problems. -->
    <div class="panel-title">Mode</div>
    <div class="box mb-4">
      <div class="d-flex flex-wrap align-center ga-2">
        <strong>{{ LABELS.mode[t.mode] }}</strong>
        <v-spacer />
        <v-btn v-for="m in t.can.modes" :key="m" size="small" variant="outlined" :loading="saver.saving.value" @click="setMode(m)">Move to {{ m }}</v-btn>
      </div>
      <p v-if="modeNote" class="mt-1 note">{{ modeNote }}</p>
      <div v-if="blocks.length" class="mt-2">
        <div class="problems-head must">Must fix before it can leave Edit mode</div>
        <ul><li v-for="m in blocks" :key="m">{{ m }}</li></ul>
      </div>
      <div v-if="warns.length" class="mt-2">
        <div class="problems-head check">Worth checking</div>
        <ul><li v-for="m in warns" :key="m">{{ m }}</li></ul>
      </div>
      <p v-if="!problems.length" class="mt-1 note">No problems found.</p>
    </div>

    <!-- Settings. -->
    <div class="panel-title">Settings</div>
    <v-table class="classic-table info mb-4" density="compact">
      <tbody>
        <tr>
          <th>Name</th>
          <td>
            {{ t.name }}
            <FieldEditor v-if="t.can.edit" what="the name" :value="t.name" :valid="(v: string) => v.trim().length > 0" @save="(v: string) => setInfo({ name: v })">
              <template #default="{ model }"><v-text-field v-model="model.value" label="Name" maxlength="80" counter="80" /></template>
            </FieldEditor>
          </td>
        </tr>
        <tr>
          <th>Description</th>
          <td>
            <!-- Cleaned by the server, as every game description. -->
            <div class="d-flex align-start ga-1">
              <div class="description" v-html="t.description || '<i>None yet.</i>'" />
              <FieldEditor v-if="t.can.edit" what="the description" :value="t.description" width="460" @save="(v: string) => setInfo({ description: v })">
                <template #default="{ model }"><v-textarea v-model="model.value" label="Description" rows="5" auto-grow hint="Links and simple formatting are kept; anything else is removed." persistent-hint /></template>
              </FieldEditor>
            </div>
          </td>
        </tr>
        <tr>
          <th>Players</th>
          <td>
            {{ t.players }}, drawn as {{ t.playerSets.length === 1 ? 'one set' : `sets of ${t.playerSets.join(', ')}` }}
            <FieldEditor
              v-if="t.can.edit"
              what="the players"
              :value="{ players: t.players, sets: formatPlayerSets(t.playerSets) }"
              :valid="(v: { players: number; sets: string }) => parsePlayerSets(v.sets).length > 0"
              @save="(v: { players: number; sets: string }) => setInfo({ players: v.players, playerSets: parsePlayerSets(v.sets) })"
            >
              <template #default="{ model }">
                <v-number-input v-model="model.value.players" label="Players" :min="1" :max="50" control-variant="stacked" />
                <v-text-field v-model="model.value.sets" label="Player sets" hint="How many roles each set gives, e.g. 9, or 7,1,1: they add up to the players." persistent-hint />
              </template>
            </FieldEditor>
          </td>
        </tr>
        <tr>
          <th>Options</th>
          <td>
            Deaths reveal the role: {{ yesNo(t.roleReveal) }} · Random Night 0 views: {{ yesNo(t.randomN0) }} · Random Tinker:
            {{ yesNo(t.randomTinker) }} · Random White Hat: {{ yesNo(t.randomWhiteHat) }}
            <FieldEditor
              v-if="t.can.edit"
              what="the options"
              width="380"
              :value="{ roleReveal: t.roleReveal, randomN0: t.randomN0, randomTinker: t.randomTinker, randomWhiteHat: t.randomWhiteHat }"
              @save="setInfo"
            >
              <template #default="{ model }">
                <v-checkbox v-model="model.value.roleReveal" label="Deaths reveal the role" />
                <v-checkbox v-model="model.value.randomN0" label="Random Night 0 views (the game opens at Day 1)" />
                <v-checkbox v-model="model.value.randomTinker" label="A random villager becomes a Tinker" />
                <v-checkbox v-model="model.value.randomWhiteHat" label="A random villager becomes a White Hat" />
              </template>
            </FieldEditor>
          </td>
        </tr>
        <tr>
          <th>Priest</th>
          <td>
            {{ LABELS.priest[t.priest] }}
            <FieldEditor v-if="t.can.edit" what="the priest" :value="t.priest" width="380" @save="(v: AmTemplate['priest']) => setInfo({ priest: v })">
              <template #default="{ model }"><v-select v-model="model.value" :items="priests" label="What the priest learns" /></template>
            </FieldEditor>
          </td>
        </tr>
      </tbody>
    </v-table>

    <!-- Roles. -->
    <div class="panel-title">
      Roles ({{ t.roles.length }})
      <FieldEditor
        v-if="t.can.edit"
        what="a role"
        title="Add a role"
        :value="newRole('villager', 1)"
        ok-text="Add"
        allow-pristine
        width="480"
        location="bottom end"
        @save="addRole"
      >
        <template #activator="{ props: menu }"><a href="#" class="add-role" v-bind="menu" @click.prevent>Add a role</a></template>
        <template #default="{ model }"><RoleFields :model="model" :template="t" :index="null" /></template>
      </FieldEditor>
    </div>
    <v-table class="classic-table roles mb-4" density="compact">
      <thead>
        <tr>
          <th>Set</th>
          <th>Role</th>
          <th>Side</th>
          <th>Night action</th>
          <th>Group</th>
          <th>Before Day 1</th>
          <th>View</th>
          <th>Death reveals</th>
          <th>Attribute</th>
          <th>Parity</th>
          <th>Takes over from</th>
          <th v-if="t.can.edit" />
        </tr>
      </thead>
      <tbody>
        <tr v-if="!t.roles.length"><td :colspan="t.can.edit ? 12 : 11">No roles yet.</td></tr>
        <tr v-for="{ r, i } in sortedRoles" :key="r.id">
          <td class="text-end">{{ r.set }}</td>
          <td class="nowrap">
            <v-icon
              v-if="roleMark.get(i)"
              :icon="roleMark.get(i)!.level === 'block' ? '$error' : '$warning'"
              :color="roleMark.get(i)!.level === 'block' ? 'error' : 'warning'"
              size="14"
              :title="roleMark.get(i)!.text.join(' ')"
            />
            {{ catalogRole(r.role).name }}
          </td>
          <td :class="`side-${r.side.toLowerCase()}`">{{ r.side }}</td>
          <td>{{ actionText(r) }}</td>
          <td>{{ r.group ?? '' }}</td>
          <td>{{ n0Text(r) }}</td>
          <td>{{ viewText(r) }}</td>
          <td>{{ revealText(r) }}</td>
          <td>{{ attributeText(r) }}</td>
          <td>{{ r.parity ? 'Yes' : '' }}</td>
          <td>{{ promotionText(r) }}</td>
          <td v-if="t.can.edit" class="nowrap">
            <FieldEditor :what="catalogRole(r.role).name" :value="plain(r)" width="480" location="bottom end" @save="(v: AmRole) => saveRole(r, v)">
              <template #default="{ model }"><RoleFields :model="model" :template="t" :index="i" /></template>
            </FieldEditor>
            <v-btn v-if="t.can.copyRoles" :icon="mdiContentCopy" size="x-small" density="compact" variant="text" :title="`Copy this ${catalogRole(r.role).name}`" :aria-label="`Copy this ${catalogRole(r.role).name}`" @click="copyRole(r)" />
            <FieldEditor :what="`delete ${catalogRole(r.role).name}`" :title="`Delete this ${catalogRole(r.role).name}?`" :value="null" ok-text="Delete" ok-color="error" allow-pristine width="320" location="bottom end" @save="deleteRole(r)">
              <template #activator="{ props: menu }"><v-btn v-bind="menu" icon="$delete" size="x-small" density="compact" variant="text" :title="`Delete this ${catalogRole(r.role).name}`" :aria-label="`Delete this ${catalogRole(r.role).name}`" /></template>
              <template #default>
                <p class="text-body-2">{{ r.usedByGames ? "A past game's player had this role, so the server will refuse to delete it." : 'It is removed from the template.' }}</p>
              </template>
            </FieldEditor>
          </td>
        </tr>
      </tbody>
    </v-table>

    <!-- The rule set and its preview. -->
    <div class="panel-title">Rule set</div>
    <div class="box mb-4">
      <v-row density="compact">
        <v-col v-if="t.can.edit" cols="12" md="6">
          <div class="preview-head">Rule set (BBCode)</div>
          <v-textarea v-model="draft" variant="outlined" density="compact" rows="16" auto-grow max-rows="30" hide-details class="ruleset" aria-label="The rule set, in BBCode" />
          <div class="d-flex ga-2 mt-2">
            <span class="note">
              Placeholders:
              <span v-for="p in PLACEHOLDERS" :key="p.tag" class="mr-2" :title="p.means"><code>{{ p.tag }}</code></span>
            </span>
            <v-spacer />
            <v-btn size="small" :disabled="!changed" @click="draft = t.ruleset">Cancel</v-btn>
            <v-btn size="small" color="primary" variant="flat" :disabled="!changed" :loading="saver.saving.value" @click="saveRuleset">Save rule set</v-btn>
          </div>
        </v-col>
        <v-col cols="12" :md="t.can.edit ? 6 : 12">
          <div class="preview-head">Preview, as the first post of a game with dusk at 4:00 PM and dawn at 8:00 AM</div>
          <div class="preview">
            <BbcodePreview v-if="draft.trim()" :text="preview" />
            <p v-else class="note">No rule set yet.</p>
          </div>
        </v-col>
      </v-row>
    </div>

    <!-- The template itself, and its games. -->
    <div class="d-flex flex-wrap ga-4 align-center mb-4">
      <FieldEditor what="a copy" title="Copy this template?" :value="null" ok-text="Copy" allow-pristine width="320" @save="copyTemplate">
        <template #activator="{ props: menu }"><a href="#" v-bind="menu" @click.prevent>Copy this template</a></template>
        <template #default><p class="text-body-2">The copy is yours, in Edit mode, to change as you like.</p></template>
      </FieldEditor>
      <a href="#" @click.prevent="download">Download as a JSON file</a>
      <FieldEditor v-if="t.can.delete" what="delete" title="Delete this template?" :value="null" ok-text="Delete" ok-color="error" allow-pristine width="320" @save="deleteTemplate">
        <template #activator="{ props: menu }"><a href="#" class="danger" v-bind="menu" @click.prevent>Delete this template</a></template>
        <template #default><p class="text-body-2">"{{ t.name }}" and its roles are deleted for good.</p></template>
      </FieldEditor>
    </div>

    <div class="panel-title">Games played with it ({{ t.games.length }})</div>
    <div class="box">
      <p v-if="!t.games.length" class="note">None yet.</p>
      <ul v-else class="games">
        <li v-for="g in t.games" :key="g.id">
          {{ g.number ? `#${g.number} ` : '' }}<router-link v-if="g.threadId" :to="`/game/${g.threadId}`">{{ g.title }}</router-link><template v-else>{{ g.title }}</template> ({{ g.status }}{{ g.winner ? `, ${g.winner} won` : '' }})
        </li>
      </ul>
    </div>
  </template>

  <v-snackbar :model-value="saver.notice.value !== null" :color="saver.notice.value?.error ? 'error' : undefined" timeout="5000" @update:model-value="(v: boolean) => !v && (saver.notice.value = null)">
    {{ saver.notice.value?.text }}
  </v-snackbar>
</template>

<style scoped>
.box {
  border: 1px solid #8888ff;
  padding: 6px 10px;
  background: rgb(var(--v-theme-table-cell));
}
.note {
  color: #555;
  font-size: 11px;
}
.problems-head {
  font-weight: bold;
}
.problems-head.must {
  color: #b00020;
}
.problems-head.check {
  color: #a15c00;
}
ul {
  margin-left: 20px;
}
.info th {
  width: 130px;
  text-align: right;
  vertical-align: top;
  white-space: nowrap;
}
.description :deep(p) {
  margin: 0;
}
.nowrap {
  white-space: nowrap;
}
.side-good {
  color: #1a5fb4;
}
.side-evil {
  color: #b00020;
}
.side-other {
  color: #6a3d9a;
}
.add-role {
  position: absolute;
  right: 8px;
  font-weight: normal;
}
.ruleset :deep(textarea) {
  font-family: Menlo, Consolas, monospace;
  font-size: 12px;
}
.preview-head {
  font-weight: bold;
  font-size: 11px;
  margin-bottom: 4px;
}
.preview {
  border: 1px solid #ccd;
  background: #fff;
  padding: 8px 10px;
  max-height: 620px;
  overflow-y: auto;
}
.danger {
  color: #b00020;
}
.games {
  margin: 0 0 0 20px;
}
</style>
