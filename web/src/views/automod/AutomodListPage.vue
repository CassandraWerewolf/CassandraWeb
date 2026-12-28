<!-- Automod templates (/automod, step 10; the old automod/index.php): every template
     with its owner, players, mode and games played. From here: start an automod game,
     make a new template (a name, then its page), import one from a JSON file, or copy
     one (the copy is yours, in Edit mode). Login required. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { AmTemplateList } from 'cassy-shared/api'
import { AM_IMPORT_MAX_BYTES } from 'cassy-shared/api'
import { amTemplateCopy, amTemplateCreate, amTemplateImport, amTemplates } from 'cassy-shared/client'
import { ref, watchEffect } from 'vue'
import { useRouter } from 'vue-router'
import ClassicTable from '@/components/ClassicTable.vue'
import FieldEditor from '@/components/FieldEditor.vue'
import LoadState from '@/components/LoadState.vue'
import { useSaveAction } from '@/composables/useSaveAction'
import { amLinks } from '@/lib/automod'
import type { Column } from '@/lib/columns'
import { playerUrl } from '@/lib/game'

watchEffect(() => (document.title = 'Automod Templates'))
const links = amLinks
const router = useRouter()
const list = useQuery({ key: ['automod', 'templates'], query: amTemplates })
const saver = useSaveAction(() => [['automod']])
const search = ref('')

type Row = AmTemplateList[number]
const columns: Column<Row>[] = [
  { key: 'name', title: 'Template', shown: true, locked: true, sortValue: (t) => t.name.toLowerCase() },
  { key: 'ownerName', title: 'Owner', shown: true, sortValue: (t) => t.ownerName.toLowerCase() },
  { key: 'players', title: 'Players', shown: true, align: 'end' },
  { key: 'mode', title: 'Mode', shown: true },
  { key: 'games', title: 'Games', shown: true, align: 'end' },
  { key: 'copy', title: '', shown: true, sortable: false },
]

async function create(name: string) {
  let id = 0
  await saver.run(async () => (id = (await amTemplateCreate({ name })).id), `Made "${name.trim()}".`)
  if (id) await router.push(links.template(id))
}
async function copy(t: Row) {
  let id = 0
  await saver.run(async () => (id = (await amTemplateCopy(t.id)).id), `Copied "${t.name}": the copy is yours, in Edit mode.`)
  if (id) await router.push(links.template(id))
}

const file = ref<HTMLInputElement | null>(null)
async function importFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  if (!f) return
  if (f.size > AM_IMPORT_MAX_BYTES) {
    saver.notice.value = { text: 'That file is too big for an automod template (1 MB at most).', error: true }
    return
  }
  let doc: unknown
  try {
    doc = JSON.parse(await f.text())
  } catch {
    saver.notice.value = { text: "That file isn't a JSON file.", error: true }
    return
  }
  let id = 0
  await saver.run(async () => (id = (await amTemplateImport(doc)).id), `Imported "${f.name}".`)
  if (file.value) file.value.value = ''
  if (id) await router.push(links.template(id))
}
</script>

<template>
  <h1 class="mb-1">Automod Templates</h1>
  <p class="mb-3 intro">
    Cassandra moderates automod games by herself. A template holds the roles and the rule set; anyone can start a game from an
    Active template. A new template is checked by an admin in Test mode before it goes Active.
  </p>

  <div class="d-flex flex-wrap ga-4 align-center mb-3">
    <router-link :to="links.start">Start an automod game</router-link>
    <FieldEditor what="a new template" title="New template" :value="''" ok-text="Make it" :valid="(n: string) => n.trim().length > 0" width="320" @save="create">
      <template #activator="{ props: menu }"><a href="#" v-bind="menu" @click.prevent>New template</a></template>
      <template #default="{ model }">
        <v-text-field v-model="model.value" label="Its name" maxlength="80" counter="80" autofocus />
        <p class="text-caption">It starts in Edit mode with an example rule set to change.</p>
      </template>
    </FieldEditor>
    <a href="#" @click.prevent="file?.click()">Import a template</a>
    <input ref="file" type="file" accept=".json,application/json" hidden @change="importFile" />
    <v-spacer />
    <v-text-field v-model="search" label="Search" density="compact" hide-details clearable style="max-width: 220px" />
  </div>

  <LoadState :ready="!!list.data.value" :error="list.error.value" />
  <ClassicTable v-if="list.data.value" id="automod.templates" title="Templates" :columns="columns" :rows="list.data.value" :search="search ?? ''" empty="No templates yet.">
    <template #title>Templates ({{ list.data.value.length }})</template>
    <template #item.name="{ item }"><router-link :to="links.template(item.id)">{{ item.name }}</router-link></template>
    <template #item.ownerName="{ item }"><router-link :to="playerUrl(item.ownerName)">{{ item.ownerName }}</router-link></template>
    <template #item.copy="{ item }">
      <FieldEditor :what="`copy ${item.name}`" :title="`Copy &quot;${item.name}&quot;?`" :value="null" ok-text="Copy" allow-pristine width="300" location="bottom end" @save="copy(item)">
        <template #activator="{ props: menu }"><a href="#" v-bind="menu" @click.prevent>[copy]</a></template>
        <template #default><p class="text-body-2">The copy is yours, in Edit mode, to change as you like.</p></template>
      </FieldEditor>
    </template>
  </ClassicTable>

  <v-snackbar :model-value="saver.notice.value !== null" :color="saver.notice.value?.error ? 'error' : undefined" timeout="5000" @update:model-value="(v: boolean) => !v && (saver.notice.value = null)">
    {{ saver.notice.value?.text }}
  </v-snackbar>
</template>

<style scoped>
.intro {
  max-width: 720px;
}
</style>
