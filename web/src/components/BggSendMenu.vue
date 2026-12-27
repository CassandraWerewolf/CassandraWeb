<!-- Something you send to BGG as yourself, with your own BGG password: a classic link whose
     form opens next to it (like FieldEditor), with the BGG password box, "Remember BGG
     password" and Send. Unlike FieldEditor it stays open while sending and shows BGG's
     answer inside, so a wrong password doesn't lose what you wrote. The fields of the
     form itself go in the default slot. Used for the "I signed up" reply and a
     moderator's GeekMail to the players. -->
<script setup lang="ts">
import { ApiError, bggPasswordSaved } from 'cassy-shared/client'
import { ref, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    /** The link that opens the form. */
    linkText: string
    /** The form's title. */
    title: string
    width?: number | string
    location?: 'bottom start' | 'bottom end' | 'end' | 'start'
    /** The form's own fields are filled in (the password is checked here). */
    ready: boolean
    /** Sends it with this password (none typed: the saved one); answers the sentence to show once it's sent. */
    send: (password: { bggPassword?: string; remember: boolean }) => Promise<string>
  }>(),
  { width: 440, location: 'bottom start' },
)
const emit = defineEmits<{ sent: [message: string]; 'update:open': [open: boolean] }>()

const open = ref(false)
const saved = ref(false)
const password = ref('')
const remember = ref(false)
const busy = ref(false)
const error = ref<string | null>(null)

watch(open, async (v) => {
  emit('update:open', v)
  if (!v) return
  password.value = ''
  remember.value = false
  error.value = null
  saved.value = false
  try {
    saved.value = (await bggPasswordSaved()).saved
  } catch {
    saved.value = false
  }
})

async function submit() {
  busy.value = true
  error.value = null
  try {
    const typed = password.value
    const message = await props.send(typed ? { bggPassword: typed, remember: remember.value } : { remember: false })
    open.value = false
    emit('sent', message)
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : 'Something went wrong; try again.'
    // A saved password BGG no longer takes is forgotten by the server.
    if (e instanceof ApiError && e.code === 'bgg_login' && !password.value) saved.value = false
  } finally {
    busy.value = false
  }
}

const field = { variant: 'outlined', density: 'compact', hideDetails: 'auto' } as const
const FORM_DEFAULTS = {
  VTextField: field,
  VTextarea: { variant: 'outlined', density: 'compact' },
  VCheckbox: { density: 'compact', hideDetails: true },
}
</script>

<template>
  <v-menu v-model="open" :close-on-content-click="false" persistent scroll-strategy="reposition" :location="location" offset="4">
    <template #activator="{ props: menu }">
      <a v-bind="menu" href="#" @click.prevent>{{ linkText }}</a>
    </template>
    <v-card :width="width" border class="bgg-send">
      <v-card-title class="editor-title">{{ title }}</v-card-title>
      <v-card-text class="pt-2 pb-0 editor-body">
        <v-defaults-provider :defaults="FORM_DEFAULTS">
          <slot />
          <v-text-field
            v-model="password"
            type="password"
            label="BGG password"
            autocomplete="current-password"
            :placeholder="saved ? '(saved in this browser)' : undefined"
            persistent-placeholder
          />
          <v-checkbox v-model="remember" :disabled="!password" label="Remember BGG password" />
          <p class="text-caption mb-2">
            Sent to BGG as you. Your BGG password is used only to send this and isn't kept, unless you
            tick Remember: then it's saved encrypted in this browser, and logging out forgets it.
          </p>
          <v-alert v-if="error" type="error" density="compact" variant="tonal" class="mb-2">{{ error }}</v-alert>
        </v-defaults-provider>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn :disabled="busy" @click="open = false">Cancel</v-btn>
        <v-btn :loading="busy" :disabled="!ready || (!password && !saved)" @click="submit">Send</v-btn>
      </v-card-actions>
    </v-card>
  </v-menu>
</template>

<style scoped>
.editor-body :deep(.v-input) {
  margin-bottom: 12px;
}
.editor-title {
  font-size: 13px;
  font-weight: bold;
  line-height: 1.4;
  padding-bottom: 0;
}
</style>
