<!-- Notifications (Settings → Notifications; plan section 6). A phone shows
     Cassandra's notifications only when the player turns them on here: the phone asks
     permission only after that tap. Then four switches for this phone, your other
     devices (each with its own switches, or removed), "Send a test", and the games you
     muted. A Safari tab on an iPhone gets a note on adding the Home Screen app instead.
     Notifications name only the game: never who wrote, the room or the words. -->
<script setup lang="ts">
import {
  mdiArrowLeft,
  mdiBellOffOutline,
  mdiBellOutline,
  mdiBellRingOutline,
  mdiCellphone,
  mdiChevronRight,
  mdiExportVariant,
  mdiForumOutline,
  mdiMessageOutline,
  mdiMonitor,
  mdiPlusBoxOutline,
  mdiShieldLockOutline,
  mdiTrashCanOutline,
  mdiWeatherNight,
  mdiWeatherSunsetDown,
} from '@mdi/js'
import type { PushDevice, PushKind, PushKinds } from 'cassy-shared/api'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import AppSheet from '@/components/AppSheet.vue'
import { formatAgo, useNow } from '@/composables/useNow'
import { errorMessage } from '@/lib/errors'
import { usePushStore } from '@/stores/push'

const push = usePushStore()
const router = useRouter()
const now = useNow()

/** The four switches, in the order shown. */
const KINDS: { kind: PushKind; title: string; subtitle: string; icon: string }[] = [
  { kind: 'messages', title: 'New messages', subtitle: 'Once per room, after 2 minutes unread', icon: mdiMessageOutline },
  { kind: 'mentionsThreads', title: 'Mentions and thread replies', subtitle: 'When someone @mentions you or answers your thread', icon: mdiForumOutline },
  { kind: 'dusk', title: 'Dusk reminder', subtitle: 'An hour before dusk in your games', icon: mdiWeatherSunsetDown },
  { kind: 'dawn', title: 'Dawn reminder', subtitle: 'An hour before dawn in your games', icon: mdiWeatherNight },
]

const error = ref<string | null>(null)
const toast = ref<string | null>(null)
const toastOpen = computed({ get: () => toast.value !== null, set: (v) => !v && (toast.value = null) })

onMounted(() => push.check().catch((e) => (error.value = errorMessage(e))))

const thisOn = computed(() => push.thisId !== null)
async function toggleThisPhone(on: boolean | null) {
  error.value = null
  try {
    if (!on) return await push.turnOff()
    if (!(await push.turnOn())) {
      error.value = push.support === 'denied' ? null : "Notifications couldn't be turned on. Try again in a moment."
    }
  } catch (e) {
    error.value = errorMessage(e)
  }
}

/** Saves one switch of a device (this phone's or another's). */
async function setKind(device: PushDevice, kind: PushKind, on: boolean | null) {
  const kinds: PushKinds = { ...device.kinds, [kind]: !!on }
  try {
    await push.setKinds(device, kinds)
  } catch (e) {
    error.value = errorMessage(e)
  }
}

const testing = ref(false)
async function sendTest(device?: PushDevice) {
  testing.value = true
  try {
    const n = await push.test(device)
    toast.value = n === 0 ? 'No devices to send to.' : `A test is on its way to ${n === 1 ? (device?.label ?? 'this phone') : `${n} devices`}.`
  } catch (e) {
    toast.value = errorMessage(e) // "one a minute" and the like
  } finally {
    testing.value = false
  }
}

// Another device, opened in a sheet: its switches, a test, Remove.
const opened = ref<PushDevice | null>(null)
const sheetOpen = computed({ get: () => opened.value !== null, set: (v) => !v && (opened.value = null) })
/** The opened device as the list has it now (its switches change while open). */
const openedNow = computed(() => push.otherDevices.find((d) => d.id === opened.value?.id) ?? opened.value)
const removing = ref(false)
async function removeOpened() {
  if (!opened.value) return
  removing.value = true
  try {
    await push.remove(opened.value)
    toast.value = `${opened.value.label ?? 'That device'} was removed.`
    opened.value = null
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    removing.value = false
  }
}

const deviceIcon = (d: PushDevice) => (d.app === 'desktop' ? mdiMonitor : mdiCellphone)
/** "Last notification 2h ago", "… yesterday", "… on Dec 3". */
function lastSeen(d: PushDevice): string {
  if (!d.lastOkAt) return 'No notifications yet'
  const ago = formatAgo(d.lastOkAt, now.value)
  const when = ago === 'now' ? 'just now' : ago === 'Yesterday' ? 'yesterday' : /^\d/.test(ago) ? `${ago} ago` : `on ${ago}`
  return `Last notification ${when}`
}
const onCount = (d: PushDevice) => {
  const n = KINDS.filter((k) => d.kinds[k.kind]).length
  return n === KINDS.length ? 'All on' : n === 0 ? 'All off' : `${n} of ${KINDS.length} on`
}

const unmuting = ref<number | null>(null)
async function unmute(gameId: number) {
  unmuting.value = gameId
  try {
    await push.setMute(gameId, false)
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    unmuting.value = null
  }
}
</script>

<template>
  <div class="notifications">
    <header class="top">
      <v-btn :icon="mdiArrowLeft" variant="text" aria-label="Back" @click="router.back()" />
      <h1 class="display">Notifications</h1>
    </header>

    <div class="page">
      <v-alert v-if="error" type="error" variant="tonal" rounded="xl" density="compact" class="mb-4" closable @click:close="error = null">
        {{ error }}
      </v-alert>

      <!-- A Safari tab on an iPhone or iPad: only the Home Screen app gets notifications. -->
      <div v-if="push.support === 'home-screen'" class="card hint">
        <v-icon :icon="mdiBellOutline" size="32" color="primary" />
        <h2 class="display">Add Cassandra to your Home Screen</h2>
        <p class="muted">On iPhone and iPad, notifications come only to the Home Screen app (iOS 16.4 or later), not to a Safari tab.</p>
        <ol>
          <li>Tap <v-icon :icon="mdiExportVariant" size="18" /> <b>Share</b> in Safari's toolbar.</li>
          <li>Choose <v-icon :icon="mdiPlusBoxOutline" size="18" /> <b>Add to Home Screen</b>.</li>
          <li>Open Cassandra from your Home Screen and come back here.</li>
        </ol>
      </div>

      <div v-else-if="push.support === 'denied'" class="card hint">
        <v-icon :icon="mdiBellOffOutline" size="32" color="warning" />
        <h2 class="display">Notifications are blocked</h2>
        <p class="muted">This phone said no to Cassandra's notifications. Turn them back on in the phone's <b>Settings → Notifications → Cassandra</b>, then come back here.</p>
      </div>

      <div v-else-if="push.support === 'unsupported'" class="card hint">
        <v-icon :icon="mdiBellOffOutline" size="32" />
        <h2 class="display">Not available here</h2>
        <p class="muted">This browser can't show notifications. Your other devices are below.</p>
      </div>

      <template v-else>
        <div class="group">
          <v-list-item
            class="row main"
            :prepend-icon="thisOn ? mdiBellRingOutline : mdiBellOutline"
            title="Notifications on this phone"
            :subtitle="thisOn ? 'On' : 'Your phone will ask first'"
            @click="toggleThisPhone(!thisOn)"
          >
            <template #append>
              <v-switch
                :model-value="thisOn"
                :loading="push.busy"
                :disabled="push.busy"
                color="primary"
                hide-details
                inset
                aria-label="Notifications on this phone"
                @click.stop
                @update:model-value="toggleThisPhone"
              />
            </template>
          </v-list-item>
        </div>

        <v-expand-transition>
          <div v-if="thisOn && push.thisDevice">
            <div class="eyebrow section">On this phone</div>
            <div class="group">
              <v-list-item
                v-for="k in KINDS"
                :key="k.kind"
                class="row"
                :prepend-icon="k.icon"
                :title="k.title"
                :subtitle="k.subtitle"
                @click="setKind(push.thisDevice, k.kind, !push.thisDevice.kinds[k.kind])"
              >
                <template #append>
                  <v-switch
                    :model-value="push.thisDevice.kinds[k.kind]"
                    color="primary"
                    hide-details
                    inset
                    :aria-label="k.title"
                    @click.stop
                    @update:model-value="(on) => setKind(push.thisDevice!, k.kind, on)"
                  />
                </template>
              </v-list-item>
            </div>
            <v-btn class="test" variant="tonal" rounded="pill" block :loading="testing" :prepend-icon="mdiBellRingOutline" @click="sendTest(push.thisDevice)">
              Send a test
            </v-btn>
          </div>
        </v-expand-transition>
      </template>

      <p class="privacy muted">
        <v-icon :icon="mdiShieldLockOutline" size="16" />
        A notification names only the game, never who wrote, the room or the words, so your lock screen gives nothing away.
      </p>

      <template v-if="push.otherDevices.length">
        <div class="eyebrow section">Your other devices</div>
        <div class="group">
          <v-list-item
            v-for="d in push.otherDevices"
            :key="d.id"
            class="row"
            :prepend-icon="deviceIcon(d)"
            :title="d.label ?? (d.app === 'desktop' ? 'A computer' : 'A phone')"
            :subtitle="`${onCount(d)} · ${lastSeen(d)}`"
            @click="opened = d"
          >
            <template #append><v-icon :icon="mdiChevronRight" size="20" class="end" /></template>
          </v-list-item>
        </div>
      </template>

      <div class="eyebrow section">Muted games</div>
      <div v-if="push.mutedGames.length" class="group">
        <v-list-item v-for="g in push.mutedGames" :key="g.id" class="row wrap" :prepend-icon="mdiBellOffOutline" :title="g.title">
          <template #append>
            <v-btn variant="text" color="primary" size="small" rounded="pill" :loading="unmuting === g.id" @click="unmute(g.id)">Unmute</v-btn>
          </template>
        </v-list-item>
      </div>
      <p v-else class="muted empty">None. To mute a game on every device, use the bell in any of its chat rooms.</p>
    </div>

    <!-- Another device: its own switches, a test, Remove. -->
    <AppSheet v-model="sheetOpen">
      <template v-if="openedNow">
        <header class="sheet-top">
          <v-icon :icon="deviceIcon(openedNow)" size="26" />
          <div>
            <div class="display sheet-title">{{ openedNow.label ?? 'A device' }}</div>
            <div class="muted small">{{ lastSeen(openedNow) }}</div>
          </div>
        </header>
        <div class="group in-sheet">
          <v-list-item
            v-for="k in KINDS"
            :key="k.kind"
            class="row"
            :prepend-icon="k.icon"
            :title="k.title"
            @click="setKind(openedNow, k.kind, !openedNow.kinds[k.kind])"
          >
            <template #append>
              <v-switch
                :model-value="openedNow.kinds[k.kind]"
                color="primary"
                hide-details
                inset
                :aria-label="k.title"
                @click.stop
                @update:model-value="(on) => setKind(openedNow!, k.kind, on)"
              />
            </template>
          </v-list-item>
        </div>
        <div class="sheet-actions">
          <v-btn variant="tonal" rounded="pill" :loading="testing" :prepend-icon="mdiBellRingOutline" @click="sendTest(openedNow)">Send a test</v-btn>
          <v-btn variant="text" rounded="pill" color="danger" :loading="removing" :prepend-icon="mdiTrashCanOutline" @click="removeOpened">Remove</v-btn>
        </div>
      </template>
    </AppSheet>

    <v-snackbar v-model="toastOpen" location="top" rounded="xl" color="surface-variant" :timeout="3500">{{ toast }}</v-snackbar>
  </div>
</template>

<style scoped>
.notifications {
  min-height: 100lvh;
}
.top {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: calc(env(safe-area-inset-top) + 6px) 12px 8px 4px;
  background: rgba(var(--v-theme-background), 0.8);
  backdrop-filter: blur(18px) saturate(160%);
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
}
h1 {
  font-size: 1.3rem;
  font-weight: 600;
}
.page {
  padding-top: 18px;
  padding-bottom: calc(32px + env(safe-area-inset-bottom));
}
.section {
  margin: 24px 4px 8px;
}
/* Each group is one card of rows, as in Settings. */
.group {
  border-radius: 18px;
  background: rgba(var(--v-theme-on-surface), 0.06);
  overflow: hidden;
}
.row {
  min-height: 60px;
  padding: 6px 10px 6px 14px;
}
.row.main :deep(.v-list-item-title) {
  font-weight: 650;
}
.row :deep(.v-list-item__spacer) {
  width: 14px !important;
}
.row :deep(.v-list-item-subtitle) {
  opacity: 0.65;
  font-size: 0.8rem;
  white-space: normal;
}
.row.wrap :deep(.v-list-item-title) {
  white-space: normal;
  line-height: 1.3;
}
.group .row + .row {
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.07);
}
.end {
  opacity: 0.5;
}
.test {
  margin-top: 12px;
}
.privacy {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  margin: 18px 6px 0;
  font-size: 0.8rem;
  line-height: 1.4;
}
.privacy .v-icon {
  flex: none;
  margin-top: 1px;
}
.empty {
  margin: 0 6px;
  font-size: 0.85rem;
}
/* The Home Screen and blocked notes. */
.card {
  border-radius: 22px;
  padding: 22px 20px;
  background: rgba(var(--v-theme-card), 0.78);
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}
.hint h2 {
  margin: 10px 0 6px;
  font-size: 1.25rem;
  font-weight: 600;
}
.hint p {
  font-size: 0.9rem;
  line-height: 1.45;
}
.hint ol {
  margin: 14px 0 0 20px;
  display: grid;
  gap: 8px;
  font-size: 0.92rem;
}
.sheet-top {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 22px 20px 12px;
}
.sheet-title {
  font-size: 1.2rem;
  font-weight: 600;
}
.small {
  font-size: 0.8rem;
}
.in-sheet {
  margin: 0 16px;
}
.sheet-actions {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  padding: 16px 16px calc(20px + env(safe-area-inset-bottom));
}
</style>
