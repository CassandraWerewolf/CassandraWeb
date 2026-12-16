<!-- Every bottom sheet in the app: Vuetify's v-bottom-sheet + v-card, with the
     app's look (rounded top, card colour, a faint top edge) and swipe down to close.
     A sheet supplies only its contents:

       <AppSheet v-model="open" scrollable>
         <header>…</header>
         <v-card-text>…</v-card-text>
       </AppSheet>

     The contents sit directly in the card, so `scrollable` works as Vuetify's does
     (a v-card-text, or any element with overflow-y: auto, takes the scroll). -->
<script setup lang="ts">
import { useSheetSwipe } from '@/composables/useSheetSwipe'

const open = defineModel<boolean>({ default: false })
withDefaults(defineProps<{ maxWidth?: number | string; scrollable?: boolean }>(), {
  maxWidth: 640,
  scrollable: false,
})

const swipe = useSheetSwipe(() => (open.value = false))
</script>

<template>
  <v-bottom-sheet v-model="open" inset :max-width="maxWidth" :scrollable="scrollable" @after-leave="swipe.reset">
    <v-card v-touch="swipe.handlers" class="app-sheet" :style="swipe.style.value">
      <slot />
    </v-card>
  </v-bottom-sheet>
</template>

<style scoped>
.app-sheet {
  border-radius: 24px 24px 0 0 !important;
  max-height: 88vh;
  background: rgb(var(--v-theme-card)) !important;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.1);
}
/* Lists inside a sheet take the sheet's colour instead of painting surface bands. */
.app-sheet :deep(.v-list) {
  background: transparent;
}
</style>
