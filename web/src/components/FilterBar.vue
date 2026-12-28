<!-- The front page's filter: complexity levels, "only games I'm in" and a text match on
     titles and moderators, applied to every panel. A filter can be saved under a name
     and picked again later from its chip. -->
<script setup lang="ts">
import { mdiContentSave, mdiFilterRemove } from '@mdi/js'
import { storeToRefs } from 'pinia'
import { computed, ref } from 'vue'
import { COMPLEXITIES } from '@/lib/frontPage'
import { useFrontPageStore } from '@/stores/frontPage'
import { useUserStore } from '@/stores/user'

const store = useFrontPageStore()
const user = useUserStore()
const { filter, savedFilters } = storeToRefs(store)

const isEmpty = computed(() => !filter.value.complexities.length && !filter.value.mineOnly && !filter.value.text)

// The "Save this filter" prompt.
const naming = ref(false)
const name = ref('')
function startSaving() {
  name.value = ''
  naming.value = true
}
function save() {
  const n = name.value.trim()
  if (!n) return
  store.saveFilter(n)
  naming.value = false
}
</script>

<template>
  <v-sheet class="filter-bar d-flex flex-wrap align-center ga-3 px-2 py-1 mb-4" border>
    <span class="font-weight-bold">Filter:</span>

    <v-chip-group v-model="filter.complexities" multiple filter column>
      <v-chip v-for="c in COMPLEXITIES" :key="c" :value="c" variant="outlined">
        <img :src="`/images/${c}_small.png`" :alt="c" class="mr-1" />
        {{ c }}
      </v-chip>
    </v-chip-group>

    <!-- Only a logged-in player has games they're in. -->
    <v-checkbox v-if="user.loggedIn" v-model="filter.mineOnly" label="Only games I'm in" density="compact" hide-details />

    <v-text-field
      v-model="filter.text"
      placeholder="Title or moderator"
      density="compact"
      variant="outlined"
      hide-details
      clearable
      class="text-filter"
    />

    <v-btn :prepend-icon="mdiFilterRemove" size="small" :disabled="isEmpty" @click="store.clearFilter()">Clear</v-btn>
    <v-btn :prepend-icon="mdiContentSave" size="small" :disabled="isEmpty" @click="startSaving">Save this filter</v-btn>

    <template v-if="savedFilters.length">
      <span class="font-weight-bold">Saved:</span>
      <v-chip
        v-for="f in savedFilters"
        :key="f.name"
        closable
        variant="tonal"
        color="primary"
        @click="store.applyFilter(f.name)"
        @click:close="store.deleteFilter(f.name)"
      >
        {{ f.name }}
      </v-chip>
    </template>

    <!-- The page's own buttons (Customize), at the right end of the bar. -->
    <div class="ms-auto"><slot /></div>
  </v-sheet>

  <v-dialog v-model="naming" max-width="360">
    <v-card title="Save this filter" border>
      <v-card-text>
        <v-text-field v-model="name" label="Name" density="compact" variant="outlined" autofocus hide-details @keyup.enter="save" />
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn @click="naming = false">Cancel</v-btn>
        <v-btn color="primary" :disabled="!name.trim()" @click="save">Save</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.filter-bar {
  background: rgb(var(--v-theme-table-cell));
}
/* Vuetify's labels and fields are 1rem (16 px); the classic page text is 12 px. */
.filter-bar :deep(.v-label),
.filter-bar :deep(.v-field) {
  font-size: 12px;
}
.filter-bar :deep(.v-field) {
  --v-input-control-height: 30px;
}
/* A fixed width: as a flex item, a v-text-field would shrink to nothing. */
.text-filter {
  flex: 0 0 220px;
}
</style>
