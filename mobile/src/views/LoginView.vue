<!-- Log in with your Cassandra user name and password: the same account and the
     same checks as the site (POST /api/login). "New here? Create an account" and
     "Forgot your password?" open one sheet in two wordings, with one call: a
     password by BGG GeekMail (POST /api/password-request), as the site's
     /password/request?new and /password/request pages do. -->
<script setup lang="ts">
import { mdiAccountOutline, mdiAlertCircleOutline, mdiCheckCircleOutline, mdiClose, mdiEyeOffOutline, mdiEyeOutline, mdiLockOutline, mdiTimerSandEmpty, mdiWeb } from '@mdi/js'
import { ApiError, requestPassword } from 'cassy-shared/client'
import { computed, onBeforeUnmount, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import AppSheet from '@/components/AppSheet.vue'
import CassyAvatar from '@/components/CassyAvatar.vue'
import { useSessionStore } from '@/stores/session'
import { errorMessage } from '@/lib/errors'

/** True while the app runs on fake data (the login screen lists the test accounts). */
const isMock = import.meta.env.MODE === 'mock'

const session = useSessionStore()
const route = useRoute()
const router = useRouter()

const name = ref('')
const password = ref('')
const remember = ref(false)
const showPassword = ref(false)
const busy = ref(false)
// Why you're here (your login ended, or you were blocked), until you try again.
const error = ref(session.notice ?? '')

// Too many failed logins: the server says how long to wait (Retry-After). The
// button counts it down and stays off until then.
const waitUntil = ref(0)
const now = ref(Date.now())
const ticker = setInterval(() => (now.value = Date.now()), 1000)
onBeforeUnmount(() => clearInterval(ticker))
const waitLeft = computed(() => Math.max(0, Math.ceil((waitUntil.value - now.value) / 1000)))
const waitText = computed(() => {
  const s = waitLeft.value
  return `Try again in ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})

const canSubmit = computed(() => !!name.value.trim() && !!password.value && !busy.value && waitLeft.value === 0)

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
    if (e instanceof ApiError && e.code === 'throttled') waitUntil.value = Date.now() + (e.retryAfter ?? 60) * 1000
    password.value = ''
  } finally {
    busy.value = false
  }
}

// "New here? Create an account" and "Forgot your password?": a password by BGG GeekMail.
/** Which link opened the sheet: a new account, or a forgotten password (only the words differ). */
type AskMode = 'new' | 'forgot'

/** The sheet's words for each link. */
const ASK_TEXT: Record<AskMode, { title: string; intro: string; button: string }> = {
  new: {
    title: 'Create an account',
    intro: 'Cassandra uses your BoardGameGeek name. Type it and Cassandra sends your password to your BGG GeekMail.',
    button: 'Send me a password',
  },
  forgot: {
    title: 'Forgot your password?',
    intro: "Type your BoardGameGeek name and Cassandra sends a new password to your BGG GeekMail. Your old password stops working once it's sent.",
    button: 'Send a new password',
  },
}

const askOpen = ref(false)
const askMode = ref<AskMode>('forgot')
const askText = computed(() => ASK_TEXT[askMode.value])
const askName = ref('')
const asking = ref(false)
const askError = ref('')
const askedFor = ref<string | null>(null)

function openAsk(mode: AskMode) {
  askMode.value = mode
  askName.value = name.value.trim()
  askError.value = ''
  askedFor.value = null
  askOpen.value = true
}

async function ask() {
  if (!askName.value.trim() || asking.value) return
  asking.value = true
  askError.value = ''
  try {
    askedFor.value = (await requestPassword(askName.value.trim())).name
  } catch (e) {
    askError.value = errorMessage(e)
  } finally {
    asking.value = false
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
        <template v-if="waitLeft">
          <v-icon :icon="mdiTimerSandEmpty" start />
          <span class="nums">{{ waitText }}</span>
        </template>
        <template v-else>Log in</template>
      </v-btn>
    </form>

    <div class="links">
      <a href="#" @click.prevent="openAsk('new')">New here? Create an account</a>
      <a href="#" @click.prevent="openAsk('forgot')">Forgot your password?</a>
      <!-- The app's Full site tab (open to the logged out too): the player stays in the app. -->
      <router-link class="muted" to="/site"><v-icon :icon="mdiWeb" size="15" /> Open the full site</router-link>
    </div>

    <AppSheet v-model="askOpen">
      <div class="sheet-head">
        <span class="sheet-title display">{{ askText.title }}</span>
        <v-btn :icon="mdiClose" variant="text" aria-label="Close" @click="askOpen = false" />
      </div>
      <div v-if="askedFor" class="asked">
        <v-icon :icon="mdiCheckCircleOutline" color="success" size="36" />
        <p v-if="askMode === 'new'">
          Your account is ready. Your password is on its way to <b>{{ askedFor }}</b> by BGG GeekMail. It can take a few minutes.
        </p>
        <p v-else>A new password is on its way to <b>{{ askedFor }}</b> by BGG GeekMail. It can take a few minutes.</p>
        <v-btn rounded="pill" variant="tonal" @click="askOpen = false">Back to log in</v-btn>
      </div>
      <form v-else class="ask" novalidate @submit.prevent="ask">
        <p class="muted">{{ askText.intro }}</p>
        <v-text-field
          v-model="askName"
          label="Your BGG user name"
          autocomplete="username"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          variant="solo-filled"
          flat
          hide-details
          :prepend-inner-icon="mdiAccountOutline"
        />
        <div v-if="askError" class="err" role="alert">
          <v-icon :icon="mdiAlertCircleOutline" size="18" />
          <span>{{ askError }}</span>
        </div>
        <v-btn type="submit" block size="large" color="primary" rounded="pill" :loading="asking" :disabled="!askName.trim()">
          {{ askText.button }}
        </v-btn>
      </form>
    </AppSheet>

    <div v-if="isMock" class="mock-note">
      <b>Mockup accounts</b><br />
      Todd / wolf → logs in · Banned / wolf → blocked · anything else → wrong password (three in a row → wait 2 minutes)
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
.sheet-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 12px 4px 20px;
}
.sheet-title {
  font-size: 1.15rem;
  font-weight: 600;
}
.ask,
.asked {
  display: grid;
  gap: 14px;
  padding: 8px 20px calc(20px + env(safe-area-inset-bottom));
}
.ask p,
.asked p {
  margin: 0;
  font-size: 0.92rem;
  line-height: 1.45;
}
.ask .err {
  margin-bottom: 0;
}
.asked {
  justify-items: center;
  text-align: center;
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
