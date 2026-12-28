<!-- The physics guide (/help/physics): docs/guides/physics.md, turned into HTML when the
     site is built (markdown.ts), so the repo's guide and this page never differ. Public, as
     the Moderator's Guide. Linked from the Physics page and the Moderator's Guide. -->
<script setup lang="ts">
import { watchEffect } from 'vue'
import guide from '../../../docs/guides/physics.md'

watchEffect(() => (document.title = 'Cassandra Physics Guide'))
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- our own guide, made at build time -->
  <article class="guide" v-html="guide" />
</template>

<style scoped>
/* Long text: the site's font, at a readable line length (as the Moderator's Guide). */
.guide {
  max-width: 720px;
}
.guide :deep(h1) {
  margin-bottom: 12px;
}
.guide :deep(h2) {
  margin: 16px 0 4px;
}
.guide :deep(h3) {
  margin: 12px 0 4px;
}
.guide :deep(p) {
  margin-bottom: 8px;
}
.guide :deep(ul),
.guide :deep(ol) {
  padding-left: 20px;
  margin-bottom: 8px;
}
.guide :deep(li) {
  margin-bottom: 4px;
}
/* Tables in the classic look: plain borders, the old header color. */
.guide :deep(table) {
  border-collapse: collapse;
  margin-bottom: 12px;
}
.guide :deep(th),
.guide :deep(td) {
  border: 1px solid #999;
  padding: 2px 6px;
  vertical-align: top;
  text-align: left;
}
.guide :deep(th) {
  background: rgb(var(--v-theme-table-head));
}
.guide :deep(code) {
  font-size: 11px;
}
.guide :deep(pre) {
  background: #f4f4f4;
  border: 1px solid #ccc;
  padding: 6px 8px;
  overflow-x: auto;
  margin-bottom: 12px;
}
</style>
