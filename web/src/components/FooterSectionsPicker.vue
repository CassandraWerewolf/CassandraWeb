<!-- The footer part of a Customize dialog: show or hide the optional footer sections.
     The footer is on every page, so every page's Customize dialog changes the same
     setting (stores/footer.ts). Items for a v-list. -->
<script setup lang="ts">
import { FOOTER_SECTIONS } from '@/lib/footerLinks'
import { useFooterStore } from '@/stores/footer'

const footer = useFooterStore()
const optionalSections = FOOTER_SECTIONS.filter((s) => s.optional)
const fixedSections = FOOTER_SECTIONS.filter((s) => !s.optional)
  .map((s) => s.title)
  .join(', ')
</script>

<template>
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
</template>
