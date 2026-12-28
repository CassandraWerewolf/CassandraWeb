<!-- BBCode shown as BGG shows it (lib/bbcode.ts makes the safe HTML). Colors and
     sizes arrive as data attributes and are applied here through each element's
     style, which the page's security policy allows (it refuses style attributes). -->
<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { bbcodeHtml } from '@/lib/bbcode'

const props = defineProps<{ text: string }>()
const box = ref<HTMLElement | null>(null)
const html = computed(() => bbcodeHtml(props.text))

watch(
  [html, box],
  async () => {
    await nextTick()
    for (const el of box.value?.querySelectorAll<HTMLElement>('[data-bb-color]') ?? []) el.style.color = el.dataset.bbColor ?? ''
    for (const el of box.value?.querySelectorAll<HTMLElement>('[data-bb-size]') ?? []) el.style.fontSize = `${el.dataset.bbSize}px`
  },
  { immediate: true },
)
</script>

<template>
  <!-- bbcodeHtml escapes everything and adds only its own tags. -->
  <div ref="box" class="bb" v-html="html" />
</template>

<style scoped>
.bb {
  font-family: Arial, Helvetica, sans-serif;
  font-size: 13px;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.bb :deep(.bb-red) {
  color: #c00;
}
.bb :deep(.bb-green) {
  color: #080;
}
.bb :deep(.bb-blue) {
  color: #00c;
}
.bb :deep(.bb-center) {
  text-align: center;
}
.bb :deep(.bb-spoiler) {
  background: #222;
  color: #222;
}
.bb :deep(.bb-spoiler:hover) {
  color: #fff;
}
.bb :deep(.bb-quote) {
  border-left: 3px solid #aab;
  background: #f2f2f8;
  margin: 4px 0;
  padding: 2px 8px;
}
.bb :deep(.bb-quote-who) {
  font-weight: bold;
  font-size: 0.9em;
}
.bb :deep(.bb-hr) {
  border: 0;
  border-top: 1px solid #aab;
  margin: 6px 0;
}
</style>
