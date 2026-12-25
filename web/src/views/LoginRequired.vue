<!-- In place of a page that needs a login (the old "Login Required" page): the
     login dialog opens by itself; closing it leaves this, with a link to open it again. -->
<script setup lang="ts">
import { onMounted } from 'vue'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
onMounted(() => user.openLogin())
</script>

<template>
  <div class="text-center">
    <h1>Login Required</h1>
    <p>You must <a href="#" @click.prevent="user.openLogin()">log in</a> to see this page.</p>
    <p>New here? <router-link to="/password/request?new">Create an account</router-link> · <router-link to="/password/request">Forgot your password?</router-link></p>
  </div>
</template>
