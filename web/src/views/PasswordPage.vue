<!-- Change your password (/password; the old password.php): your current password, the
     new one twice. The new one must be at least 8 characters and not your user name (the
     server checks again: passwordProblem). A wrong current password counts toward the
     login limits, as a wrong login does. On success your other browsers and devices are
     logged out and this one stays logged in. Needs a login. MOCKUP: nothing is sent; a
     current password of "wrong" shows the refusal (step 7.3 moves it to
     PUT /api/me/password). -->
<script setup lang="ts">
import { mdiEye, mdiEyeOff } from '@mdi/js'
import { computed, ref, watchEffect } from 'vue'
import MockupNote from '@/components/MockupNote.vue'
import { useUserStore } from '@/stores/user'
import { useMockSaveStore } from '@/stores/mockSave'

watchEffect(() => (document.title = 'Change Password'))
const user = useUserStore()
const mockSave = useMockSaveStore()

const MIN = 8
const current = ref('')
const next = ref('')
const again = ref('')
const show = ref(false)
const sending = ref(false)
const error = ref<string | null>(null)
const done = ref(false)

const rules = {
  long: (v: string) => [...v].length >= MIN || `At least ${MIN} characters.`,
  notName: (v: string) => v.toLowerCase() !== user.name.toLowerCase() || "It can't be your user name.",
  same: (v: string) => v === next.value || "The two new passwords don't match.",
}
const ready = computed(
  () => current.value !== '' && rules.long(next.value) === true && rules.notName(next.value) === true && again.value === next.value,
)

async function submit() {
  if (!ready.value) return
  error.value = null
  sending.value = true
  await new Promise((r) => setTimeout(r, 400))
  sending.value = false
  if (current.value === 'wrong') {
    error.value = 'Your current password is wrong, please try again.'
    current.value = ''
    return
  }
  mockSave.saved({ method: 'PUT', path: '/api/me/password', body: { current: '…', new: '…' } })
  done.value = true
}
</script>

<template>
  <MockupNote text='nothing is sent. Type "wrong" as the current password to see the refusal.' />

  <h1 class="mb-3">Change Password</h1>

  <v-alert v-if="done" type="success" variant="tonal" class="box">
    Your password was changed. Your other browsers and devices have been logged out; this one stays logged in.
    <div class="mt-2"><router-link to="/">Return to the front page</router-link></div>
  </v-alert>

  <v-card v-else class="box pa-4" border flat>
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
        :error-messages="error ?? []"
        @update:model-value="error = null"
      />
      <v-text-field
        v-model="next"
        label="New password"
        :type="show ? 'text' : 'password'"
        autocomplete="new-password"
        variant="outlined"
        density="compact"
        class="mb-2"
        :rules="[rules.long, rules.notName]"
        :hint="`At least ${MIN} characters, and not your user name.`"
        persistent-hint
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
        <v-btn type="submit" color="primary" :disabled="!ready" :loading="sending">Change Password</v-btn>
      </div>
      <p class="note mt-3 mb-0">
        Changing it logs out your other browsers and devices. Forgot your current password?
        <a href="/signup.php">Request a new one</a>.
      </p>
    </v-form>
  </v-card>
</template>

<style scoped>
.box {
  max-width: 440px;
}
.note {
  font-size: 0.9em;
  color: #555;
}
</style>
