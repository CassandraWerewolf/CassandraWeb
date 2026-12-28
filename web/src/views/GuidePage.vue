<!-- Help (/help) and its guides (/help/customize, /help/notifications, /help/automod,
     /help/physics): each a file in docs/guides/, turned into HTML when the site is built
     (markdown.ts), so the repo's guide and its page never differ. Public. Linked from the
     menu bar and the footer. A link to another of the site's pages opens without
     reloading the site. -->
<script setup lang="ts">
import { computed, watchEffect } from 'vue'
import { useRouter } from 'vue-router'
import automod from '../../../docs/guides/automod.md'
import customize from '../../../docs/guides/customize.md'
import help from '../../../docs/guides/help.md'
import notifications from '../../../docs/guides/notifications.md'
import physics from '../../../docs/guides/physics.md'

const props = defineProps<{
  /** The guide, from the address; none for the Help page itself. */
  guide?: string
}>()

/** Each guide's page and its browser tab title, by its name in the address. */
const GUIDES: Record<string, { html: string; title: string }> = {
  automod: { html: automod, title: 'Cassandra Automod Guide' },
  customize: { html: customize, title: 'Customize Your Layout' },
  notifications: { html: notifications, title: 'Cassandra Notifications' },
  physics: { html: physics, title: 'Cassandra Physics Guide' },
}
const page = computed(() => (props.guide && GUIDES[props.guide]) || { html: help, title: 'Cassandra Help' })
watchEffect(() => (document.title = page.value.title))

const router = useRouter()

/**
 * Opens a link to one of this site's pages in place (as a router-link does). Other
 * links (other sites, the phone app at /m/, anything the router doesn't know), and
 * clicks that ask for a new tab or window, are left to the browser.
 * @param e - a click inside the guide
 */
function follow(e: MouseEvent) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  const href = (e.target as Element | null)?.closest('a')?.getAttribute('href')
  if (!href?.startsWith('/') || href.startsWith('//') || !router.resolve(href).matched.length) return
  e.preventDefault()
  void router.push(href)
}
</script>

<template>
  <!-- eslint-disable-next-line vue/no-v-html -- our own guides, made at build time -->
  <article class="guide" @click="follow" v-html="page.html" />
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
/* Screenshots: never wider than the text, with a thin frame. */
.guide :deep(img) {
  max-width: 100%;
  border: 1px solid #ccc;
  margin: 4px 0 8px;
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
