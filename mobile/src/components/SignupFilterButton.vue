<!-- The sign-ups filters: one button that opens a bottom sheet with every option
     (Yelp's "Filters" sheet). A dot on the button shows that some settings differ
     from the defaults. The settings live in the sign-ups store, so the Sign-ups tab
     and the home screen's strip always agree. -->
<script setup lang="ts">
import { mdiClose, mdiTuneVariant } from '@mdi/js'
import AppSheet from '@/components/AppSheet.vue'
import { storeToRefs } from 'pinia'
import { computed, ref } from 'vue'
import type { Complexity } from 'cassy-shared/api'
import { COMPLEXITY, SORTS, type SignupSort } from '@/lib/signups'
import { useSignupsStore } from '@/stores/signups'

const signups = useSignupsStore()
const { hideStale, levels, sort } = storeToRefs(signups)
const open = ref(false)

function toggleLevel(level: Complexity) {
  levels.value = levels.value.includes(level) ? levels.value.filter((l) => l !== level) : [...levels.value, level]
}
function pickSort(value: SignupSort) {
  sort.value = value
}

const label = computed(() => (signups.changedCount ? 'Filters, some changed' : 'Filters'))

</script>

<template>
  <v-chip variant="outlined" class="pill" :class="{ on: signups.changedCount > 0 }" :aria-label="label" @click="open = true">
    <v-icon :icon="mdiTuneVariant" size="20" />
    <!-- Inline: a floating badge would be cut off by the chip's edge. -->
    <v-badge :model-value="signups.changedCount > 0" color="primary" dot inline class="count" />
  </v-chip>

  <AppSheet v-model="open" scrollable>
      <div class="sheet-head">
        <v-btn rounded="pill" variant="outlined" @click="signups.resetFilters()">Reset</v-btn>
        <span class="sheet-title display">Filters</span>
        <v-btn :icon="mdiClose" variant="text" aria-label="Close" @click="open = false" />
      </div>
      <v-divider />
      <v-card-text class="pa-0 options">
        <div class="section display">Complexity</div>
        <div class="level-pills">
          <v-chip
            v-for="(c, level) in COMPLEXITY"
            :key="level"
            variant="outlined"
            class="pill"
            :class="{ on: levels.includes(level) }"
            @click="toggleLevel(level)"
          >
            <v-icon :icon="c.icon" :color="c.color" start size="18" />
            {{ level }}
          </v-chip>
        </div>
        <v-divider class="mx-4" />

        <div class="section display">Show</div>
        <v-list>
          <v-list-item
            title="Hide stale games"
            :subtitle="`Start date passed over 3 days ago (${signups.staleCount})`"
            @click="hideStale = !hideStale"
          >
            <template #append>
              <v-checkbox-btn v-model="hideStale" color="primary" @click.stop />
            </template>
          </v-list-item>
        </v-list>
        <v-divider class="mx-4" />

        <div class="section display">Sort</div>
        <v-radio-group :model-value="sort" hide-details>
          <v-list>
            <v-list-item v-for="s in SORTS" :key="s.value" :title="s.title" @click="pickSort(s.value)">
              <template #append>
                <v-radio :value="s.value" color="primary" @click.stop="pickSort(s.value)" />
              </template>
            </v-list-item>
          </v-list>
        </v-radio-group>
      </v-card-text>
  </AppSheet>
</template>

<style scoped>
/* Yelp-style pills. Off: a faint outline, no fill. On: a strong outline in the
   primary color and a soft moon-blue fill (theme color pill-on). The border stays
   1px either way (the extra weight is an inset shadow), so nothing moves. */
.pill {
  color: rgba(var(--v-theme-on-surface), 0.85);
  border-color: rgba(var(--v-theme-on-surface), 0.2);
  transition: background-color 0.15s, border-color 0.15s, color 0.15s;
}
.pill.on {
  color: rgb(var(--v-theme-primary));
  border-color: rgb(var(--v-theme-primary));
  background-color: rgb(var(--v-theme-pill-on));
  box-shadow: inset 0 0 0 0.5px rgb(var(--v-theme-primary));
  font-weight: 600;
}
.count {
  margin-left: 2px;
}
.sheet-head {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  padding: 12px 12px 8px 20px;
}
.sheet-head > :first-child {
  justify-self: start;
}
.sheet-head > :last-child {
  justify-self: end;
}
.sheet-title {
  font-size: 1.15rem;
  font-weight: 600;
}
.section {
  padding: 18px 20px 6px;
  font-size: 1.05rem;
  font-weight: 600;
}
.options {
  padding-bottom: env(safe-area-inset-bottom) !important;
}
.level-pills {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 6px 20px 18px;
}
</style>
