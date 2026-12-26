<!-- Users and levels (step 7.7; the old admin/user_ids.php and privileged_users.php, and
     the level changes that used to be SQL by hand): every account with its id and level,
     filtered by level in the address (?level=privileged|admin|staff|blocked), a level
     editor beside each row but your own, and the record of level changes. Level 1.
     A block takes effect at the player's next page; unblocked, they log in again. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import type { AdminUser, AdminUsersFilter, Level } from 'cassy-shared/api'
import { adminUsers, levelChanges, setUserLevel } from 'cassy-shared/client'
import { mdiMagnify } from '@mdi/js'
import { computed, ref, watchEffect } from 'vue'
import { useRoute } from 'vue-router'
import ClassicTable from '@/components/ClassicTable.vue'
import FieldEditor from '@/components/FieldEditor.vue'
import LoadState from '@/components/LoadState.vue'
import { useSaveAction } from '@/composables/useSaveAction'
import { LEVEL_CHOICES, LEVEL_TEXT } from '@/lib/admin'
import { chatTime } from '@/lib/chat'
import type { Column } from '@/lib/columns'
import { playerUrl } from '@/lib/game'
import { useUserStore } from '@/stores/user'

const route = useRoute()
const user = useUserStore()
watchEffect(() => (document.title = 'Cassandra Users'))

/** The filters, as the old pages had them (privileged: admins and staff). */
const FILTERS: { value: AdminUsersFilter; title: string }[] = [
  { value: 'all', title: 'All' },
  { value: 'privileged', title: 'Admins and staff' },
  { value: 'admin', title: 'Admins' },
  { value: 'staff', title: 'Staff' },
  { value: 'blocked', title: 'Blocked' },
]
const filter = computed<AdminUsersFilter>(() => FILTERS.find((f) => f.value === route.query.level)?.value ?? 'all')
const usersKey = computed(() => ['admin', 'users', filter.value])
const list = useQuery(() => ({ key: usersKey.value, query: () => adminUsers(filter.value) }))
const rows = computed(() => list.data.value ?? [])
const changes = useQuery({ key: ['admin', 'levelChanges'], query: () => levelChanges() })
const saver = useSaveAction(() => [['admin', 'users'], ['admin', 'levelChanges']])
const search = ref('')

const columns: Column<AdminUser>[] = [
  { key: 'id', title: 'User ID', shown: true, align: 'end' },
  { key: 'name', title: 'User', shown: true, locked: true },
  { key: 'level', title: 'Level', shown: true, sortValue: (u) => u.level, text: (u) => LEVEL_TEXT[u.level] },
  { key: 'edit', title: '', shown: true, sortable: false },
]
const save = (u: AdminUser, level: Level) => saver.run(() => setUserLevel(u.id, level), `${u.name} is now ${LEVEL_TEXT[level]}.`)
</script>

<template>
  <h1 class="mb-1">Cassandra Users</h1>
  <p class="mb-2"><router-link to="/admin">Admin Index Page</router-link></p>
  <div class="mb-3">
    <template v-for="(f, i) in FILTERS" :key="f.value">
      <template v-if="i"> : </template>
      <strong v-if="f.value === filter">{{ f.title }}</strong>
      <router-link v-else :to="{ path: '/admin/users', query: f.value === 'all' ? {} : { level: f.value } }">{{ f.title }}</router-link>
    </template>
  </div>

  <LoadState :ready="!!list.data.value" :error="list.error.value" />
  <template v-if="list.data.value">
    <v-text-field v-model="search" :prepend-inner-icon="mdiMagnify" label="Search names, ids and levels" variant="outlined" density="compact" clearable hide-details class="search mb-2" />
    <ClassicTable id="admin.users" title="Users" :columns="columns" :rows="rows" :search="search ?? ''" :empty="search ? 'No one matches.' : 'No one.'">
      <template #title>Users ({{ rows.length }})</template>
      <template #item.name="{ item }"><router-link :to="playerUrl(item.name)">{{ item.name }}</router-link></template>
      <template #item.level="{ item }"><span :class="{ blocked: item.level === 0 }">{{ LEVEL_TEXT[item.level as Level] }}</span></template>
      <template #item.edit="{ item }">
        <span v-if="item.id === user.id" class="note">you</span>
        <FieldEditor v-else :what="`${item.name}'s level`" :value="item.level" width="380" location="bottom end" @save="(v: Level) => save(item, v)">
          <template #default="{ model }">
            <v-radio-group v-model="model.value" hide-details>
              <v-radio v-for="c in LEVEL_CHOICES" :key="c.value" :value="c.value" :label="c.title" />
            </v-radio-group>
          </template>
        </FieldEditor>
      </template>
    </ClassicTable>
  </template>

  <h2 class="mt-6 mb-1">Level changes</h2>
  <p class="note mb-2">Every change, newest first (the latest 100). Nobody can change their own level.</p>
  <LoadState :ready="!!changes.data.value" :error="changes.error.value" />
  <v-table v-if="changes.data.value" density="compact" class="changes">
    <thead>
      <tr><th>When</th><th>User</th><th>From</th><th>To</th><th>Changed by</th></tr>
    </thead>
    <tbody>
      <tr v-for="c in changes.data.value" :key="c.id">
        <td>{{ chatTime(c.at) }}</td>
        <td><router-link :to="playerUrl(c.user.name)">{{ c.user.name }}</router-link></td>
        <td>{{ LEVEL_TEXT[c.from] }}</td>
        <td :class="{ blocked: c.to === 0 }">{{ LEVEL_TEXT[c.to] }}</td>
        <td>{{ c.changedBy.name }}</td>
      </tr>
      <tr v-if="!changes.data.value.length"><td colspan="5">No changes yet.</td></tr>
    </tbody>
  </v-table>

  <v-snackbar :model-value="saver.notice.value !== null" :color="saver.notice.value?.error ? 'error' : undefined" timeout="5000" @update:model-value="(v: boolean) => !v && (saver.notice.value = null)">
    {{ saver.notice.value?.text }}
  </v-snackbar>
</template>

<style scoped>
.search {
  max-width: 420px;
}
.blocked {
  color: #a00;
  font-weight: bold;
}
.note {
  color: #666;
  font-size: 12px;
}
.changes {
  max-width: 760px;
}
</style>
