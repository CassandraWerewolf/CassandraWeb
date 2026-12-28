<!-- The one login on the site (the old "Cassandra Werewolf Login Page" form, as a
     dialog over the page you're on). Opened from the menu's "Log In" or by a page
     that needs a login; after logging in you stay on the same page, which reloads
     its data. The messages are the server's own. -->
<script setup lang="ts">
import { ApiError } from 'cassy-shared/client'
import { ref, watch } from 'vue'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
const name = ref('')
const password = ref('')
const remember = ref(false)
const error = ref<string | null>(null)
const busy = ref(false)

// A fresh start each time it opens (the name you typed stays).
watch(
  () => user.loginOpen,
  (open) => {
    if (open) {
      error.value = null
      password.value = ''
    }
  },
)

async function submit() {
  if (busy.value) return
  if (name.value.trim() === '' || password.value === '') {
    error.value = 'Enter your user name and password.'
    return
  }
  busy.value = true
  error.value = null
  try {
    await user.login({ name: name.value.trim(), password: password.value, remember: remember.value })
    password.value = ''
  } catch (err) {
    error.value = err instanceof ApiError ? err.message : 'Something went wrong. Please try again.'
    password.value = ''
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <v-dialog v-model="user.loginOpen" max-width="380">
    <v-card title="Log In" border>
      <v-form @submit.prevent="submit">
        <v-card-text class="pb-0">
          <v-text-field
            v-model="name"
            label="User Name"
            autocomplete="username"
            density="compact"
            variant="outlined"
            autofocus
            name="username"
          />
          <v-text-field
            v-model="password"
            label="Password"
            type="password"
            autocomplete="current-password"
            density="compact"
            variant="outlined"
            name="password"
          />
          <v-checkbox v-model="remember" label="Permanent Login (less secure)" density="compact" hide-details />
          <v-alert v-if="error" type="error" variant="tonal" density="compact" class="mt-2 login-error">{{ error }}</v-alert>
          <p class="mt-3 help">
            New here? <router-link to="/password/request?new" @click="user.loginOpen = false">Create an account</router-link> ·
            <router-link to="/password/request" @click="user.loginOpen = false">Forgot your password?</router-link>
          </p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn @click="user.loginOpen = false">Cancel</v-btn>
          <v-btn type="submit" color="primary" :loading="busy">Log In</v-btn>
        </v-card-actions>
      </v-form>
    </v-card>
  </v-dialog>
</template>

<style scoped>
.help {
  font-size: 12px;
}
</style>
