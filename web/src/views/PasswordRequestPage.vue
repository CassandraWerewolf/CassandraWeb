<!-- Create an Account (/password/request?new) and Forgot Your Password? (/password/request);
     the old signup.php; POST /api/password-request, step 6. One form for both: your BGG
     user name, and Cassandra GeekMails you a new password (a name she doesn't know gets
     an account first). Only the words differ. Public: anyone may ask, for any name, so the server
     limits it (5 requests an hour from one connection, one GeekMail an hour to one name)
     and checks a new name on BGG. The answer is the server's own message; on success the
     old page's welcome text. The password itself is made and set when the GeekMail goes
     out (the jobs service), never shown here. -->
<script setup lang="ts">
import type { PasswordRequested } from 'cassy-shared/api'
import { ApiError, requestPassword } from 'cassy-shared/client'
import { useMutation } from '@pinia/colada'
import { computed, ref, watch, watchEffect } from 'vue'
import { useRoute } from 'vue-router'

const props = withDefaults(
  defineProps<{
    /** Sends the request; the mockup passes sample answers. */
    send?: (name: string) => Promise<PasswordRequested>
  }>(),
  { send: requestPassword },
)

/** The longest user name (the server's NAME_MAX_CHARS). */
const NAME_MAX_CHARS = 50

const route = useRoute()
/** Create an account (?new), else a forgotten password. */
const isNew = computed(() => 'new' in route.query)
const heading = computed(() => (isNew.value ? 'Create an Account' : 'Forgot Your Password?'))
watchEffect(() => (document.title = heading.value))

const name = ref('')
const refusal = ref<string | null>(null)
/** The name the GeekMail went to, as the account (or BGG) spells it. */
const sentTo = ref<string | null>(null)

const request = useMutation({
  mutation: (n: string) => props.send(n),
  onSuccess: (r) => (sentTo.value = r.name),
  onError: (e) => (refusal.value = e instanceof ApiError ? e.message : 'Something went wrong; try again.'),
})

// Switching between the two links starts the form again.
watch(isNew, () => {
  sentTo.value = refusal.value = null
})

function submit() {
  const n = name.value.trim()
  if (n === '' || request.isLoading.value) return
  refusal.value = null
  request.mutate(n)
}
</script>

<template>
  <template v-if="sentTo && !isNew">
    <h1 class="mb-3">Check Your GeekMail</h1>
    <p class="text">
      A new password is on its way to <b>{{ sentTo }}</b> by BGG GeekMail. It can take a few minutes. Once you've logged in, you can
      <router-link to="/password">change it</router-link>.
    </p>
  </template>

  <template v-else-if="sentTo">
    <h1 class="mb-3">Welcome to the Cassandra Werewolf Site</h1>
    <div class="text">
      <p>
        A GeekMail has just been sent to <b>{{ sentTo }}</b> with your password. It can take a few minutes to arrive. If you don't get one,
        please
        <a href="https://boardgamegeek.com/geekmail/compose?touser=Cassandra%20Project&subject=Cassandra%20New%20User%20Password%20Problems"
          >GeekMail Cassandra Project</a
        >.
      </p>
      <p>Once you've logged in, you can <router-link to="/password">change it</router-link> to one that's easier to remember.</p>
      <p>
        To sign up for a game, go to the <router-link to="/">front page</router-link>. Games in Sign-up are listed in three groups: Fast
        (run in less than 2 hours), Standard (scheduled to start on a certain date), and Standard – Starts When Full (moderators start
        these as soon as the player count is reached). Click a game's name, then "Sign Me UP!!!" on its page.
      </p>
      <p>
        We have a series of games for new players called "Hi, I want to play Werewolf online". Feel free to sign up for the next one,
        usually under Starts When Full.
      </p>
    </div>
  </template>

  <template v-else>
    <h1 class="mb-3">{{ heading }}</h1>
    <p v-if="isNew" class="text">Cassandra uses your BoardGameGeek name. Type it and Cassandra sends your password to your BGG GeekMail.</p>
    <p v-else class="text">
      Type your BoardGameGeek name and Cassandra sends a new password to your BGG GeekMail. Your old password stops working once it's
      sent.
    </p>
    <v-card class="box pa-4" border flat>
      <v-alert v-if="refusal" type="error" variant="tonal" density="compact" class="mb-3">{{ refusal }}</v-alert>
      <v-form @submit.prevent="submit">
        <v-text-field
          v-model="name"
          label="BGG user name"
          autocomplete="username"
          variant="outlined"
          density="compact"
          :maxlength="NAME_MAX_CHARS"
          autofocus
          class="mb-1"
          @update:model-value="refusal = null"
        />
        <div class="d-flex">
          <v-spacer />
          <v-btn type="submit" variant="flat" color="primary" :disabled="name.trim() === ''" :loading="request.isLoading.value"
            >{{ isNew ? 'Send Me a Password' : 'Send a New Password' }}</v-btn
          >
        </div>
      </v-form>
    </v-card>
  </template>
</template>

<style scoped>
.box {
  max-width: 460px;
}
.text {
  max-width: 720px;
}
</style>
