<!-- Vote nicknames (step 7.7, listed by player; the old bin/short.txt, edited on the server): names the vote
     counter reads as a player ("vote: bob" counts for Bobbington). Add one (stored lower
     case, one player per nickname) or delete one; the vote counter reads them at its next
     scan. Level 1. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { Person, VoteNickname } from 'cassy-shared/api'
import { addVoteNickname, deleteVoteNickname, voteNicknames } from 'cassy-shared/client'
import { computed, ref, watchEffect } from 'vue'
import ClassicTable from '@/components/ClassicTable.vue'
import FieldEditor from '@/components/FieldEditor.vue'
import LoadState from '@/components/LoadState.vue'
import PlayerPicker from '@/components/PlayerPicker.vue'
import { useSaveAction } from '@/composables/useSaveAction'
import type { Column } from '@/lib/columns'
import { playerUrl } from '@/lib/game'

watchEffect(() => (document.title = 'Vote Nicknames'))
const list = useQuery({ key: ['admin', 'nicknames'], query: voteNicknames })
/** By player, then nickname, so each player's nicknames sit together. */
const rows = computed(() =>
  [...(list.data.value ?? [])].sort((a, b) => a.user.name.localeCompare(b.user.name) || a.nickname.localeCompare(b.nickname)),
)
const saver = useSaveAction(() => [['admin', 'nicknames']])

const columns: Column<VoteNickname>[] = [
  { key: 'nickname', title: 'Nickname', shown: true, locked: true },
  { key: 'user', title: 'Counts for', shown: true, sortValue: (n) => n.user.name.toLowerCase(), text: (n) => n.user.name },
  { key: 'delete', title: '', shown: true, sortable: false },
]

const player = ref<Person | null>(null)
const nickname = ref('')
async function add() {
  const p = player.value
  const n = nickname.value.trim()
  if (!p || !n) return
  await saver.run(() => addVoteNickname(p.id, n), `"${n.toLowerCase()}" now counts for ${p.name}.`)
  if (!saver.notice.value?.error) {
    nickname.value = ''
    player.value = null
  }
}
const remove = (n: VoteNickname) => saver.run(() => deleteVoteNickname(n.id), `Deleted "${n.nickname}".`)
</script>

<template>
  <h1 class="mb-1">Vote Nicknames</h1>
  <p class="mb-2"><router-link to="/admin">Admin Index Page</router-link></p>
  <p class="mb-3">The vote counter reads each nickname as the player's name, so "vote: bob" counts for the player bob stands for. Changes count from its next scan.</p>

  <form class="d-flex flex-wrap ga-2 align-center mb-3" @submit.prevent="add">
    <v-text-field v-model="nickname" label="Nickname" maxlength="50" density="compact" hide-details style="max-width: 200px" />
    <PlayerPicker v-model="player" label="Counts for" style="max-width: 220px; min-width: 180px" />
    <v-btn type="submit" size="small" variant="outlined" :disabled="!player || !nickname.trim()" :loading="saver.saving.value">Add</v-btn>
  </form>

  <LoadState :ready="!!list.data.value" :error="list.error.value" />
  <ClassicTable v-if="list.data.value" id="admin.nicknames" title="Nicknames" :columns="columns" :rows="rows" empty="No nicknames yet.">
    <template #title>Nicknames ({{ rows.length }})</template>
    <template #item.user="{ item }"><router-link :to="playerUrl(item.user.name)">{{ item.user.name }}</router-link></template>
    <template #item.delete="{ item }">
      <FieldEditor :what="`delete ${item.nickname}`" :title="`Delete &quot;${item.nickname}&quot;?`" :value="null" ok-text="Delete" ok-color="error" allow-pristine width="320" location="bottom end" @save="remove(item)">
        <template #activator="{ props: menu }"><v-btn v-bind="menu" icon="$delete" size="x-small" density="compact" variant="text" :aria-label="`Delete ${item.nickname}`" :title="`Delete ${item.nickname}`" /></template>
        <template #default><p class="text-body-2">Votes for "{{ item.nickname }}" stop counting for {{ item.user.name }} from the next scan.</p></template>
      </FieldEditor>
    </template>
  </ClassicTable>

  <v-snackbar :model-value="saver.notice.value !== null" :color="saver.notice.value?.error ? 'error' : undefined" timeout="5000" @update:model-value="(v: boolean) => !v && (saver.notice.value = null)">
    {{ saver.notice.value?.text }}
  </v-snackbar>
</template>
