<!-- "Customize the player page": show or hide each panel, put it in one of the four
     columns or full width below them, and move it up or down; hide the game lists that
     have no games; show or hide the optional footer sections (on every page). "Back to
     the classic layout" undoes the player page's choices. -->
<script setup lang="ts">
import { mdiChevronDown, mdiChevronUp } from '@mdi/js'
import { storeToRefs } from 'pinia'
import FooterSectionsPicker from '@/components/FooterSectionsPicker.vue'
import { useFooterStore } from '@/stores/footer'
import { PLAYER_PANEL_TITLES, usePlayerPageStore } from '@/stores/playerPage'

const open = defineModel<boolean>({ required: true })
const store = usePlayerPageStore()
const footer = useFooterStore()
const { layout, hideEmpty } = storeToRefs(store)

const COLUMNS = [1, 2, 3, 4, 'below'] as const

function reset() {
  store.resetLayout()
  footer.reset()
}
</script>

<template>
  <v-dialog v-model="open" max-width="680">
    <v-card title="Customize the player page" border>
      <v-card-text class="pa-0">
        <v-list density="compact">
          <v-list-subheader>Panels (column 1 to 4, or full width below)</v-list-subheader>
          <v-list-item v-for="(p, i) in layout" :key="p.id" :title="PLAYER_PANEL_TITLES[p.id]">
            <template #prepend>
              <v-checkbox-btn v-model="p.shown" density="compact" :aria-label="`Show ${PLAYER_PANEL_TITLES[p.id]}`" />
            </template>
            <template #append>
              <v-btn-toggle v-model="p.column" mandatory density="compact" divided border class="mr-2" :aria-label="`Column for ${PLAYER_PANEL_TITLES[p.id]}`">
                <v-btn v-for="c in COLUMNS" :key="c" :value="c" size="small">{{ c === 'below' ? 'Below' : c }}</v-btn>
              </v-btn-toggle>
              <v-btn :icon="mdiChevronUp" size="small" :disabled="i === 0" aria-label="Move up" @click="store.move(p.id, -1)" />
              <v-btn :icon="mdiChevronDown" size="small" :disabled="i === layout.length - 1" aria-label="Move down" @click="store.move(p.id, 1)" />
            </template>
          </v-list-item>
          <v-list-item title="Hide lists with no games">
            <template #prepend>
              <v-checkbox-btn v-model="hideEmpty" density="compact" aria-label="Hide lists with no games" />
            </template>
          </v-list-item>

          <FooterSectionsPicker />
        </v-list>
      </v-card-text>
      <v-card-actions>
        <v-btn @click="reset">Back to the classic layout</v-btn>
        <v-spacer />
        <v-btn color="primary" @click="open = false">Done</v-btn>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>
