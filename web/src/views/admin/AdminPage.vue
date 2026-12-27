<!-- The admin menu (step 7.7; the old admin/index.php, "Admin Index Page"): levels 1-2, as
     before. Each link shows only to the levels its page allows (the old menu showed staff
     links to admin-only pages). The old site's two automod pages are one, "Automod games".
     Left out: "Clean the cache" (there is no page cache now). -->
<script setup lang="ts">
import { watchEffect } from 'vue'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
/** Level 1: the admin-only pages. */
const admin = () => user.level === 1
watchEffect(() => (document.title = 'Admin Index Page'))
</script>

<template>
  <h1 class="mb-3">Admin Index Page</h1>
  <ul class="admin-menu">
    <li><router-link to="/password/request?new">Add a BGG user and send them a password</router-link></li>
    <li v-if="admin()"><router-link to="/admin/games">Game IDs</router-link></li>
    <li v-if="admin()"><router-link to="/admin/users">Users and levels</router-link> (block, unblock, staff, admin)</li>
    <li v-if="admin()"><router-link to="/admin/nicknames">Vote nicknames</router-link> (names the vote counter reads as a player)</li>
    <li v-if="admin()"><router-link to="/admin/automod">Automod games</router-link> (running games, resume a stuck one, post to every game)</li>
    <li><router-link to="/wotw">Add Wolf of the Week</router-link></li>
  </ul>
</template>

<style scoped>
.admin-menu li {
  margin: 2px 0 2px 20px;
}
</style>
