<!-- Change your password (/password; the old password.php; PUT /api/me/password, step
     7.3): your current password, the new one twice. The new one must be at least
     PASSWORD_MIN_CHARS characters and not just your user name; the server checks again,
     with the common-password list and Pwned Passwords (by range: the password never
     leaves the server). A wrong current password counts toward the login limits, as a
     wrong login does. On success your other browsers and devices are logged out and this
     one stays logged in. Needs a login. -->
<script setup lang="ts">
import { mdiEye, mdiEyeOff } from '@mdi/js'
import { useMutation, useQueryCache } from '@pinia/colada'
import { PASSWORD_MAX_CHARS, PASSWORD_MIN_CHARS } from 'cassy-shared/api'
import { ApiError, changePassword } from 'cassy-shared/client'
import { keys } from 'cassy-shared/queries'
import { computed, ref, watchEffect } from 'vue'
import { useUserStore } from '@/stores/user'

watchEffect(() => (document.title = 'Change Password'))
const user = useUserStore()
const cache = useQueryCache()

const current = ref('')
const next = ref('')
const again = ref('')
const show = ref(false)
/** The server's refusal, on the field it's about (or above the form). */
const refusal = ref<{ field: 'current' | 'new' | 'form'; text: string } | null>(null)
const done = ref(false)

/** Characters as the server counts them: code points after NFKC normalization. */
const length = (v: string) => [...v.normalize('NFKC')].length
const rules = {
  long: (v: string) => length(v) >= PASSWORD_MIN_CHARS || `At least ${PASSWORD_MIN_CHARS} characters.`,
  short: (v: string) => length(v) <= PASSWORD_MAX_CHARS || `At most ${PASSWORD_MAX_CHARS.toLocaleString('en-US')} characters.`,
  notName: (v: string) => v.toLowerCase() !== user.name.toLowerCase() || "It can't be your user name.",
  same: (v: string) => v === next.value || "The two new passwords don't match.",
}
const ready = computed(
  () =>
    current.value !== '' &&
    rules.long(next.value) === true &&
    rules.short(next.value) === true &&
    rules.notName(next.value) === true &&
    again.value === next.value,
)

const change = useMutation({
  mutation: () => changePassword({ current: current.value, new: next.value }),
  onSuccess: () => {
    done.value = true
    current.value = next.value = again.value = ''
    // A new password clears the "change your password" notice.
    void cache.invalidateQueries({ key: [...keys.me] })
  },
  onError: (e) => {
    const text = e instanceof ApiError ? e.message : 'Something went wrong; try again.'
    const code = e instanceof ApiError ? e.code : null
    refusal.value = { field: code === 'wrong_password' ? 'current' : code === 'bad_password' ? 'new' : 'form', text }
    if (code === 'wrong_password') current.value = ''
  },
})

function submit() {
  if (!ready.value || change.isLoading.value) return
  refusal.value = null
  change.mutate()
}
const errorOn = (field: 'current' | 'new') => (refusal.value?.field === field ? [refusal.value.text] : [])
</script>

<template>
  <h1 class="mb-3">Change Password</h1>

  <v-alert v-if="done" type="success" variant="tonal" class="box">
    Your password was changed. Your other browsers and devices have been logged out; this one stays logged in.
    <div class="mt-2"><router-link to="/">Return to the front page</router-link></div>
  </v-alert>

  <v-card v-else class="box pa-4" border flat>
    <v-alert v-if="user.passwordBreached" type="warning" variant="tonal" density="compact" class="mb-4">
      The password you logged in with has appeared in a data breach elsewhere or is a very common one, so
      attackers try it first. Please choose a new one you don't use anywhere else.
    </v-alert>
    <v-alert v-if="refusal?.field === 'form'" type="error" variant="tonal" density="compact" class="mb-3">{{ refusal.text }}</v-alert>

    <v-form @submit.prevent="submit">
      <!-- The user name, hidden, so password managers file the new password under it. -->
      <input type="text" name="username" autocomplete="username" :value="user.name" hidden readonly />
      <v-text-field
        v-model="current"
        label="Current password"
        :type="show ? 'text' : 'password'"
        autocomplete="current-password"
        variant="outlined"
        density="compact"
        class="mb-2"
        autofocus
        :error-messages="errorOn('current')"
        @update:model-value="refusal = null"
      />
      <v-text-field
        v-model="next"
        label="New password"
        :type="show ? 'text' : 'password'"
        autocomplete="new-password"
        variant="outlined"
        density="compact"
        class="mb-2"
        :rules="[rules.long, rules.short, rules.notName]"
        :error-messages="errorOn('new')"
        :hint="`At least ${PASSWORD_MIN_CHARS} characters. A few ordinary words strung together make a good one.`"
        persistent-hint
        @update:model-value="refusal?.field === 'new' && (refusal = null)"
      />
      <v-text-field
        v-model="again"
        label="New password again"
        :type="show ? 'text' : 'password'"
        autocomplete="new-password"
        variant="outlined"
        density="compact"
        class="mb-1"
        :rules="[rules.same]"
      />
      <div class="d-flex align-center flex-wrap ga-2">
        <v-btn variant="text" size="small" :prepend-icon="show ? mdiEyeOff : mdiEye" @click="show = !show">
          {{ show ? 'Hide' : 'Show' }} passwords
        </v-btn>
        <v-spacer />
        <v-btn type="submit" color="primary" :disabled="!ready" :loading="change.isLoading.value">Change Password</v-btn>
      </div>
      <p class="note mt-3 mb-0">
        Any characters work, spaces and emoji included. Changing it logs out your other browsers and devices. Forgot your
        current password? <router-link to="/password/request">Request a new one</router-link>.
      </p>
    </v-form>
  </v-card>
</template>

<style scoped>
.box {
  max-width: 460px;
}
.note {
  font-size: 0.9em;
  color: #555;
}
</style>
