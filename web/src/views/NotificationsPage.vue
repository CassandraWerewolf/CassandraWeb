<!-- Notifications (step 7.5 part C; new, no old page): turn Web Push on or off in this
     browser, choose each device's kinds (new messages, mentions and thread replies, the
     dusk and dawn reminders), send a test, remove a device, unmute games. A notification
     names only the game. Logged in. -->
<script setup lang="ts">
import { useQuery } from '@pinia/colada'
import { PUSH_KINDS, PUSH_LABEL_MAX, PUSH_LABEL_REFUSED, type PushDevice, type PushKind, type PushKinds } from 'cassy-shared/api'
import { addPushDevice, forgetPushDevice, removePushDevice, renamePushDevice, setPushDevice, setPushMute, testPush } from 'cassy-shared/client'
import { keys, pushDevicesQuery, pushKeyQuery, pushSettingsQuery } from 'cassy-shared/queries'
import { computed, onMounted, ref, watch, watchEffect } from 'vue'
import FieldEditor from '@/components/FieldEditor.vue'
import LoadState from '@/components/LoadState.vue'
import { useSaveAction } from '@/composables/useSaveAction'
import { chatTime } from '@/lib/chat'
import { browserPush, deviceLabel, rememberDevice, thisDevice, type BrowserSubscription } from '@/lib/push'
import { useUserStore } from '@/stores/user'

const user = useUserStore()
watchEffect(() => (document.title = 'Notifications'))

/** Each kind's column heading. */
const KIND_TEXT: Record<PushKind, string> = {
  messages: 'New messages',
  mentionsThreads: 'Mentions and thread replies',
  dusk: 'Dusk reminder',
  dawn: 'Dawn reminder',
}

const keyQ = useQuery(pushKeyQuery)
const devicesQ = useQuery(pushDevicesQuery)
const settingsQ = useQuery(pushSettingsQuery)
const saver = useSaveAction(() => [keys.push('devices'), keys.push('settings')])

/** This browser's subscription: undefined until read. */
const subscription = ref<BrowserSubscription | null | undefined>(undefined)
const permission = ref(browserPush.permission())
onMounted(async () => {
  subscription.value = await browserPush.current()
})
/** Which of your devices this browser is (kept in localStorage, which Vue can't watch). */
const deviceId = ref(thisDevice(user.id))
watch(() => user.id, (id) => (deviceId.value = thisDevice(id)))
/** On here: the browser is subscribed and the server still lists this device. */
const onHere = computed(() => !!subscription.value && (devicesQ.data.value ?? []).some((d) => d.id === deviceId.value))
const devices = computed(() => devicesQ.data.value ?? [])

/** Turns notifications on in this browser: the browser asks first. */
async function turnOn() {
  const key = keyQ.data.value?.publicKey
  const me = user.id
  if (!key || me === null) return
  let sub: BrowserSubscription | null
  try {
    sub = await browserPush.subscribe(key)
  } catch (e) {
    saver.notice.value = { text: `This browser couldn't turn notifications on (${e instanceof Error ? e.message : String(e)}).`, error: true }
    return
  }
  permission.value = browserPush.permission()
  if (!sub) {
    saver.notice.value = { text: "Notifications weren't allowed, so nothing changed.", error: true }
    return
  }
  const got = sub
  await saver.run(async () => {
    const device = await addPushDevice(got, 'desktop', deviceLabel(navigator.userAgent))
    rememberDevice(me, device.id)
    deviceId.value = device.id
    subscription.value = got
  }, 'Notifications are on for this device.')
}

/** Turns them off in this browser, and tells the server. */
async function stopHere() {
  const endpoint = await browserPush.unsubscribe()
  if (endpoint) await forgetPushDevice(endpoint)
  if (user.id !== null) rememberDevice(user.id, null)
  deviceId.value = null
  subscription.value = null
}
const turnOff = () => saver.run(stopHere, 'Notifications are off for this device.')

/**
 * Removes a device; this one also stops in the browser.
 * @param d - the device
 */
const remove = (d: PushDevice) =>
  saver.run(() => (d.id === deviceId.value ? stopHere() : removePushDevice(d.id)), `Removed ${d.label ?? 'the device'}.`)

/**
 * Turns one kind on or off on one device.
 * @param d - the device
 * @param kind - which kind
 * @param on - on or off
 */
const setKind = (d: PushDevice, kind: PushKind, on: boolean) => {
  const kinds: PushKinds = { ...d.kinds, [kind]: on }
  return saver.run(() => setPushDevice(d.id, kinds), `${d.label ?? 'The device'}: ${KIND_TEXT[kind].toLowerCase()} ${on ? 'on' : 'off'}.`)
}

/**
 * Why a device name can't be saved, or true: 1 to 100 characters, plain text.
 * @param text - the name as typed
 */
const nameRule = (text: string) => {
  const t = text.trim()
  if (!t) return 'Give it a name.'
  if (t.length > PUSH_LABEL_MAX) return `At most ${PUSH_LABEL_MAX} characters.`
  if (PUSH_LABEL_REFUSED.test(t)) return 'A name can\'t contain < or >.'
  return true
}
/**
 * Renames a device.
 * @param d - the device
 * @param label - the new name
 */
const rename = (d: PushDevice, label: string) => saver.run(() => renamePushDevice(d.id, label.trim()), `Renamed it ${label.trim()}.`)

const tested = ref<string | null>(null)
const test = () =>
  saver.run(async () => {
    const r = await testPush()
    tested.value = r.devices === 1 ? 'Sent: your device gets it within 15 seconds.' : `Sent: your ${r.devices} devices get it within 15 seconds.`
  }, 'Test sent.')

/**
 * Unmutes a game.
 * @param id - the game's id
 * @param title - its title, for the notice
 */
const unmute = (id: number, title: string) => saver.run(() => setPushMute(id, false), `${title} is no longer muted.`)
</script>

<template>
  <h1 class="mb-2">Notifications</h1>
  <p class="mb-4 intro">
    Cassandra can tell you about new messages in your rooms, mentions and replies in your threads, and dusk and dawn an
    hour ahead in your games, even while the site is closed. A notification names only the game, never who posted or
    what they said.
  </p>

  <h2 class="mb-1">This device</h2>
  <div class="mb-5">
    <p v-if="!browserPush.supported()">This browser can't show notifications.</p>
    <LoadState v-else-if="!keyQ.data.value || subscription === undefined || !devicesQ.data.value" :ready="false" :error="keyQ.error.value ?? devicesQ.error.value" />
    <p v-else-if="!keyQ.data.value.publicKey">Notifications aren't set up on this server yet.</p>
    <p v-else-if="permission === 'denied'">Notifications are blocked for this site. Allow them in your browser's settings for this site, then reload this page.</p>
    <template v-else-if="onHere">
      <p>
        <b>On</b> for this browser. Choose what it gets below.
        <a href="#" class="ml-2" @click.prevent="test">Send a test</a> :
        <a href="#" @click.prevent="turnOff">Turn off on this device</a>
      </p>
      <p v-if="tested" class="note">{{ tested }}</p>
    </template>
    <template v-else>
      <p class="mb-2">Off for this browser.</p>
      <v-btn size="small" variant="outlined" :loading="saver.saving.value" @click="turnOn">Turn on notifications on this device</v-btn>
      <p class="note mt-1">Your browser asks you to allow them first.</p>
    </template>
  </div>

  <h2 class="mb-1">Your devices</h2>
  <LoadState :ready="!!devicesQ.data.value" :error="devicesQ.error.value" />
  <template v-if="devicesQ.data.value">
    <p v-if="!devices.length" class="mb-5">None yet.</p>
    <v-table v-else density="compact" class="devices mb-5">
      <thead>
        <tr>
          <th>Device</th>
          <th>Added</th>
          <th>Last notification</th>
          <th v-for="k in PUSH_KINDS" :key="k" class="kind">{{ KIND_TEXT[k] }}</th>
          <th></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="d in devices" :key="d.id">
          <td>
            {{ d.label ?? 'A device' }}<template v-if="d.app === 'mobile'"> (app)</template>
            <b v-if="d.id === deviceId && onHere"> (this device)</b>
            <span class="ml-1"><FieldEditor :what="`the name of ${d.label ?? 'this device'}`" :value="d.label ?? ''" width="320" :valid="(v: string) => nameRule(v) === true" @save="(v: string) => rename(d, v)">
              <template #default="{ model }">
                <v-text-field v-model="model.value" label="Name" :maxlength="PUSH_LABEL_MAX" counter :rules="[nameRule]" autofocus hide-details="auto" />
              </template>
            </FieldEditor></span>
          </td>
          <td>{{ chatTime(d.createdAt) }}</td>
          <td>{{ d.lastOkAt ? chatTime(d.lastOkAt) : 'none yet' }}</td>
          <td v-for="k in PUSH_KINDS" :key="k" class="kind">
            <v-checkbox-btn :model-value="d.kinds[k]" density="compact" class="d-inline-flex" :aria-label="`${KIND_TEXT[k]} on ${d.label ?? 'the device'}`" @update:model-value="(v: boolean | null) => setKind(d, k, !!v)" />
          </td>
          <td>
            <FieldEditor :what="`remove ${d.label ?? 'the device'}`" :title="`Remove ${d.label ?? 'this device'}?`" :value="null" ok-text="Remove" ok-color="error" allow-pristine width="320" location="bottom end" @save="remove(d)">
              <template #activator="{ props: menu }"><v-btn v-bind="menu" icon="$delete" size="x-small" density="compact" variant="text" :aria-label="`Remove ${d.label ?? 'the device'}`" :title="`Remove ${d.label ?? 'the device'}`" /></template>
              <template #default><p class="text-body-2">It gets no more notifications. You can turn them on again from that device.</p></template>
            </FieldEditor>
          </td>
        </tr>
      </tbody>
    </v-table>
  </template>

  <h2 class="mb-1">Muted games</h2>
  <LoadState :ready="!!settingsQ.data.value" :error="settingsQ.error.value" />
  <template v-if="settingsQ.data.value">
    <p v-if="!settingsQ.data.value.mutedGames.length">None. To mute a game, use "Mute notifications from this game" on its page or in its chat.</p>
    <ul v-else class="muted">
      <li v-for="g in settingsQ.data.value.mutedGames" :key="g.id">
        <router-link v-if="g.threadId" :to="`/game/${g.threadId}`">{{ g.title }}</router-link>
        <template v-else>{{ g.title }}</template>
        <a href="#" class="ml-2" @click.prevent="unmute(g.id, g.title)">[unmute]</a>
      </li>
    </ul>
  </template>

  <v-snackbar :model-value="saver.notice.value !== null" :color="saver.notice.value?.error ? 'error' : undefined" timeout="5000" @update:model-value="(v: boolean) => !v && (saver.notice.value = null)">
    {{ saver.notice.value?.text }}
  </v-snackbar>
</template>

<style scoped>
.intro {
  max-width: 760px;
}
.note {
  color: #666;
  font-size: 12px;
}
.devices {
  max-width: 1000px;
}
.kind {
  text-align: center;
  width: 110px;
}
.muted li {
  margin-left: 20px;
}
</style>
