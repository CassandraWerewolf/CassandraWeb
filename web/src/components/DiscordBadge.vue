<!-- The footer's Discord badge (Todd, 2026-12-25): the old img.shields.io badge's look
     ("chat | 24 online", the same colours), drawn by the site from GET /api/discord, so
     browsers never contact Discord or shields.io and the page policy allows only our own
     images. The count is Discord's (members it shows as online), read by our server at
     most every 10 minutes; until it's known the right half says "Discord". Shown only to
     logged-in players (the footer's loggedInOnly), so the query runs only then. -->
<script setup lang="ts">
import { computed } from 'vue'
import { useQuery } from '@pinia/colada'
import { discordQuery } from 'cassy-shared/queries'

const { data } = useQuery(discordQuery)

const right = computed(() => (data.value?.online != null ? `${data.value.online} online` : 'Discord'))
</script>

<template>
  <span class="discord-badge" role="img" :aria-label="`Discord chat: ${right}`">
    <span class="left">chat</span><span class="right">{{ right }}</span>
  </span>
</template>

<style scoped>
.discord-badge {
  display: inline-flex;
  height: 20px;
  border-radius: 3px;
  overflow: hidden;
  font: 11px/20px Verdana, Geneva, 'DejaVu Sans', sans-serif;
  vertical-align: middle;
}
.discord-badge span {
  padding: 0 6px;
  background-image: linear-gradient(rgb(187 187 187 / 0.1), rgb(0 0 0 / 0.1));
}
.left {
  background-color: #8888ff;
  color: #fff;
  text-shadow: 0 1px 0 rgb(1 1 1 / 0.3);
}
.right {
  background-color: #d1d1d1;
  color: #333;
  text-shadow: 0 1px 0 rgb(204 204 204 / 0.3);
}
</style>
