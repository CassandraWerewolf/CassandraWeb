<!-- Log in with your Cassandra user name and password: the same account and the
     same checks as the full site (phase 2: api/login.php calls the site's login code). -->
<script setup lang="ts">
import { mdiAccountOutline, mdiAlertCircleOutline, mdiEyeOffOutline, mdiEyeOutline, mdiLockOutline, mdiWeb } from '@mdi/js'
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import CassyAvatar from '@/components/CassyAvatar.vue'
import { useSessionStore } from '@/stores/session'
import { isMock } from '@/api'
import { ApiError } from '@/api/errors'
import { errorMessage } from '@/lib/errors'

const session = useSessionStore()
const route = useRoute()
const router = useRouter()

const name = ref('')
const password = ref('')
const remember = ref(false)
const showPassword = ref(false)
const busy = ref(false)
const error = ref('')

const canSubmit = computed(() => !!name.value.trim() && !!password.value && !busy.value)

/** Where to go after logging in: only a path inside the app, never another site. */
function nextPath(): string {
  const next = route.query.next
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') ? next : '/'
}

async function submit() {
  if (!canSubmit.value) return
  busy.value = true
  error.value = ''
  try {
    await session.login({ name: name.value.trim(), password: password.value, remember: remember.value })
    await router.replace(nextPath())
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : `Couldn't reach Cassandra: ${errorMessage(e)}`
    password.value = ''
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="login">
    <div class="brand">
      <CassyAvatar :size="96" />
      <h1 class="display">Cassandra</h1>
      <p class="muted">Your Cassandra Werewolf games, on your phone</p>
    </div>

    <form class="glass form" novalidate @submit.prevent="submit">
      <v-text-field
        v-model="name"
        label="User name"
        autocomplete="username"
        autocapitalize="off"
        autocorrect="off"
        spellcheck="false"
        variant="solo-filled"
        flat
        hide-details
        :prepend-inner-icon="mdiAccountOutline"
        class="mb-3"
      />
      <v-text-field
        v-model="password"
        label="Password"
        :type="showPassword ? 'text' : 'password'"
        autocomplete="current-password"
        variant="solo-filled"
        flat
        hide-details
        :prepend-inner-icon="mdiLockOutline"
        :append-inner-icon="showPassword ? mdiEyeOffOutline : mdiEyeOutline"
        @click:append-inner="showPassword = !showPassword"
      />

      <label class="remember">
        <v-checkbox-btn v-model="remember" color="primary" />
        <span>
          Keep me logged in
          <small class="muted">Not on a shared phone</small>
        </span>
      </label>

      <v-expand-transition>
        <div v-if="error" class="err" role="alert">
          <v-icon :icon="mdiAlertCircleOutline" size="18" />
          <span>{{ error }}</span>
        </div>
      </v-expand-transition>

      <v-btn type="submit" block size="large" color="primary" rounded="pill" :loading="busy" :disabled="!canSubmit">
        Log in
      </v-btn>
    </form>

    <div class="links">
      <a href="https://cassandrawerewolf.com/signup.php">Need a password? Request one</a>
      <a class="muted" href="https://cassandrawerewolf.com/"><v-icon :icon="mdiWeb" size="15" /> Open the full site</a>
    </div>

    <div v-if="isMock" class="mock-note">
      <b>Mockup accounts</b><br />
      Todd / wolf → logs in · Banned / wolf → blocked · anything else → wrong password
    </div>
  </main>
</template>

<style scoped>
.login {
  min-height: 100dvh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 24px;
  max-width: 420px;
  margin: 0 auto;
  padding: calc(32px + env(safe-area-inset-top)) 20px calc(32px + env(safe-area-inset-bottom));
}
.brand {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}
.brand h1 {
  margin-top: 14px;
  font-size: 2.4rem;
  font-weight: 600;
  line-height: 1;
}
.brand p {
  margin-top: 8px;
  text-wrap: balance;
  font-size: 0.95rem;
}
.form {
  padding: 18px;
  border-radius: 28px;
}
.remember {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 12px 0 16px -8px;
  cursor: pointer;
  font-size: 0.95rem;
}
.remember :deep(.v-selection-control) {
  flex: none; /* keep the label next to the box */
}
.remember small {
  display: block;
  font-size: 0.78rem;
}
.err {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin-bottom: 12px;
  padding: 10px 12px;
  border-radius: 14px;
  font-size: 0.9rem;
  background: rgba(var(--v-theme-danger), 0.14);
  color: rgb(var(--v-theme-danger));
}
.links {
  display: grid;
  justify-items: center;
  gap: 12px;
  font-size: 0.9rem;
}
.links a {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  text-decoration: none;
  color: rgb(var(--v-theme-primary));
}
.links a.muted {
  color: inherit;
}
.mock-note {
  padding: 10px 14px;
  border: 1px dashed rgba(var(--v-theme-warning), 0.5);
  border-radius: 14px;
  font-size: 0.8rem;
  line-height: 1.5;
  text-align: center;
  color: rgba(var(--v-theme-on-surface), 0.75);
}
</style>
