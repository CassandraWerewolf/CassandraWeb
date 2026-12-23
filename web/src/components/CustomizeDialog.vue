<!-- "Customize the front page": show or hide each panel, put it in the left or right
     column, and move it up or down; show or hide the optional footer sections (the
     footer is on every page). "Back to the classic layout" undoes every choice (panels,
     columns, sorting, footer), but keeps saved filters. -->
<script setup lang="ts">
import { mdiChevronDown, mdiChevronUp } from '@mdi/js'
import { storeToRefs } from 'pinia'
import { FOOTER_SECTIONS } from '@/lib/footerLinks'
import { panelDef } from '@/lib/panels'
import { useFooterStore } from '@/stores/footer'
import { useFrontPageStore } from '@/stores/frontPage'

const open = defineModel<boolean>({ required: true })
const store = useFrontPageStore()
const footer = useFooterStore()
const { layout } = storeToRefs(store)

const optionalSections = FOOTER_SECTIONS.filter((s) => s.optional)
const fixedSections = FOOTER_SECTIONS.filter((s) => !s.optional)
  .map((s) => s.title)
  .join(', ')

function reset() {
  store.resetLayout()
  footer.reset()
}
</script>

<template>
  <v-dialog v-model="open" max-width="640">
    <v-card title="Customize the front page" border>
      <v-card-text class="pa-0">
        <v-list density="compact">
          <v-list-subheader>Panels</v-list-subheader>
          <v-list-item v-for="(p, i) in layout" :key="p.id" :title="panelDef(p.id).title">
            <template #prepend>
              <v-checkbox-btn v-model="p.shown" density="compact" :aria-label="`Show ${panelDef(p.id).title}`" />
            </template>
            <template #append>
              <v-btn-toggle v-model="p.side" mandatory density="compact" divided border class="mr-2">
                <v-btn value="left" size="small">Left</v-btn>
                <v-btn value="right" size="small">Right</v-btn>
              </v-btn-toggle>
              <v-btn :icon="mdiChevronUp" size="small" :disabled="i === 0" aria-label="Move up" @click="store.move(p.id, -1)" />
              <v-btn :icon="mdiChevronDown" size="small" :disabled="i === layout.length - 1" aria-label="Move down" @click="store.move(p.id, 1)" />
            </template>
          </v-list-item>

          <v-list-subheader>Footer links (on every page)</v-list-subheader>
          <v-list-item v-for="s in optionalSections" :key="s.id" :title="s.title">
            <template #prepend>
              <v-checkbox-btn
                :model-value="footer.isShown(s.id)"
                density="compact"
                :aria-label="`Show ${s.title}`"
                @update:model-value="(v: boolean | null) => footer.setShown(s.id, !!v)"
              />
            </template>
          </v-list-item>
          <v-list-item :subtitle="`${fixedSections} links are always shown.`" />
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
