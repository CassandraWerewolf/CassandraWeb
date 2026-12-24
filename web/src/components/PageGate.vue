<!-- The page, or what stands in its place when you may not see it: "Login Required"
     (with the login dialog open) or "Access Denied". The address stays the same, so a
     login shows exactly the page you asked for. The page itself isn't created until
     you may see it, so it asks the API for nothing before then. -->
<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { pageAccess } from '@/auth/access'
import { useUserStore } from '@/stores/user'
import AccessDenied from '@/views/AccessDenied.vue'
import LoginRequired from '@/views/LoginRequired.vue'

const route = useRoute()
const user = useUserStore()
const access = computed(() => pageAccess(route.meta, user.level))
</script>

<template>
  <LoginRequired v-if="access === 'login'" />
  <AccessDenied v-else-if="access === 'denied'" />
  <router-view v-else />
</template>
