<!-- A player's profile (/profile/:name; the old players/show_player_profile.php with
     edit_profile.php and add_profile.php): the "get to know your fellow players" fields,
     each row labeled as before. Others see only the filled-in rows, with the age (never
     the birthday). On your own profile every row shows, each with a pencil that opens its
     editor beside the row (FieldEditor); a save sends the whole profile
     (PUT /api/me/profile). A player who never made a profile starts from the same page:
     no separate "add your profile" step. Needs a login, as before.
     Left out: the BGG "recent plays" widget (a script from BGG, which our security rules
     block) and Social Sites (decided in January). MOCKUP on sample data
     (mock/players.ts) until step 7.3 moves it to GET /api/players/:id/profile. -->
<script setup lang="ts">
import type { Profile, ProfileInput } from 'cassy-shared/api'
import { computed, ref, watch, watchEffect } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import FieldEditor from '@/components/FieldEditor.vue'
import MockupNote from '@/components/MockupNote.vue'
import { playerUrl } from '@/lib/game'
import { MOCK_EMPTY_PROFILE, MOCK_PROFILE, MOCK_ZONES } from '@/mock/players'
import { useMockSaveStore } from '@/stores/mockSave'

const route = useRoute()
const router = useRouter()
const mockSave = useMockSaveStore()
const name = computed(() => String(route.params.name))
watchEffect(() => (document.title = `Profile for ${name.value}`))

// Mockup: whose eyes (?as=other|self|new|none).
type View = 'other' | 'self' | 'new' | 'none'
const view = computed<View>({
  get: () => (['self', 'new', 'none'].includes(String(route.query.as)) ? (route.query.as as View) : 'other'),
  set: (v) => void router.replace({ query: v === 'other' ? {} : { as: v } }),
})
const profile = ref<Profile>(MOCK_PROFILE)
watch(
  view,
  (v) => {
    const base = v === 'new' || v === 'none' ? MOCK_EMPTY_PROFILE : MOCK_PROFILE
    profile.value = { ...base, name: name.value, mine: v === 'self' || v === 'new' }
  },
  { immediate: true },
)

type Key = Exclude<keyof ProfileInput, never>
type Kind = 'text' | 'long' | 'date' | 'gender' | 'zone' | 'number' | 'color'

interface Row {
  key: Key | 'avatar'
  /** The old page's label (the Bio column's comment). */
  label: string
  kind: Kind | 'avatar'
  /** At most this many characters (the API's limits). */
  max?: number
}
const ROWS: Row[] = [
  { key: 'avatar', label: 'BGG Avatar', kind: 'avatar' },
  { key: 'realName', label: 'Real Life Name', kind: 'text', max: 50 },
  { key: 'email', label: 'E-mail Address', kind: 'text', max: 50 },
  { key: 'twitter', label: 'Twitter Name', kind: 'text', max: 50 },
  { key: 'nameOrigin', label: 'Origin of Username', kind: 'long' },
  { key: 'birthday', label: 'Birthday', kind: 'date' },
  { key: 'gender', label: 'Gender', kind: 'gender' },
  { key: 'location', label: 'Location', kind: 'text', max: 200 },
  { key: 'timeZone', label: 'Time Zone', kind: 'zone' },
  { key: 'mbti', label: 'MBTI', kind: 'text', max: 2000 },
  { key: 'freeHours', label: 'Typical Hours to Play WW', kind: 'long' },
  { key: 'job', label: 'Job', kind: 'long' },
  { key: 'family', label: 'Family', kind: 'long' },
  { key: 'religion', label: 'Religion', kind: 'long' },
  { key: 'maxMessages', label: 'Max New Chat Posts (0=All)', kind: 'number' },
  { key: 'comments', label: 'Anything Else', kind: 'long' },
  { key: 'chatColor', label: 'Chat Color Preference', kind: 'color' },
]

const zoneText = (z: { gmt: number; description: string }) => `(GMT${z.gmt > 0 ? ' +' : z.gmt < 0 ? ' ' : ''}${z.gmt || ''}) ${z.description}`
const zoneItems = MOCK_ZONES.map((z) => ({ value: z.zone, title: zoneText(z) }))

/** What the profile says for a row, as the API sends it (null: nothing). */
function valueOf(p: Profile, r: Row): unknown {
  switch (r.key) {
    case 'avatar':
      return p.avatar
    case 'birthday':
      return p.mine ? p.birthday : p.age
    case 'timeZone':
      return p.timeZone
    default:
      return p[r.key]
  }
}
const isEmpty = (v: unknown) => v === null || v === undefined || v === ''

/** Others see the filled-in rows; you see every row, to fill them in. */
const rows = computed(() =>
  ROWS.filter((r) => profile.value.mine || (r.key !== 'avatar' && !isEmpty(valueOf(profile.value, r))) || (r.key === 'avatar' && profile.value.avatar)),
)
const labelOf = (r: Row) => (r.kind === 'date' && !profile.value.mine ? 'Age' : r.label)

/** The profile as the save sends it (every field; null for none). */
function inputOf(p: Profile): ProfileInput {
  return {
    realName: p.realName,
    email: p.email,
    twitter: p.twitter,
    nameOrigin: p.nameOrigin,
    birthday: p.birthday,
    gender: p.gender,
    location: p.location,
    timeZone: p.timeZone?.zone ?? null,
    mbti: p.mbti,
    freeHours: p.freeHours,
    job: p.job,
    family: p.family,
    religion: p.religion,
    maxMessages: p.maxMessages ?? 0,
    comments: p.comments,
    chatColor: p.chatColor as ProfileInput['chatColor'],
  }
}
/** The value an editor starts from. */
function editValue(r: Row): string | number | null {
  const p = profile.value
  if (r.key === 'timeZone') return p.timeZone?.zone ?? null
  if (r.key === 'avatar') return null
  return (p[r.key] as string | number | null) ?? (r.kind === 'number' ? 0 : r.kind === 'color' ? '#000000' : null)
}
/** Mockup: changes the page and shows the request the real page sends. */
function save(r: Row, value: unknown) {
  const v = typeof value === 'string' && value.trim() === '' ? null : value
  const p = { ...profile.value, hasProfile: true }
  if (r.key === 'timeZone') p.timeZone = MOCK_ZONES.find((z) => z.zone === v) ?? null
  else if (r.key === 'birthday') {
    p.birthday = v as string | null
    p.age = v ? new Date().getFullYear() - Number(String(v).slice(0, 4)) : null
  } else if (r.key !== 'avatar') (p as Record<string, unknown>)[r.key] = v
  profile.value = p
  mockSave.saved({ method: 'PUT', path: '/api/me/profile', body: inputOf(p) })
}
/** The date input gives a Date; the API wants yyyy-mm-dd. */
const isoDate = (d: unknown) => (d instanceof Date ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` : (d as string | null))

const avatarMessage = ref<string | null>(null)
function refreshAvatar() {
  avatarMessage.value = 'Your avatar already matches BGG.'
  mockSave.saved({ method: 'POST', path: '/api/me/avatar/refresh' })
}

const today = new Date().toISOString().slice(0, 10)
</script>

<template>
  <MockupNote>
    <span>Seen by:</span>
    <v-btn-toggle v-model="view" mandatory density="compact" divided border>
      <v-btn value="other" size="small">Another player</v-btn>
      <v-btn value="self" size="small">{{ name }}</v-btn>
      <v-btn value="new" size="small">{{ name }}, no profile yet</v-btn>
      <v-btn value="none" size="small">Another player, no profile</v-btn>
    </v-btn-toggle>
  </MockupNote>

  <h1 class="mb-2">Profile for {{ name }}</h1>

  <div class="links mb-3">
    <div><router-link :to="playerUrl(name)">Cassandra Stats</router-link></div>
    <div><a :href="`https://boardgamegeek.com/user/${encodeURIComponent(name)}`">BGG Profile</a></div>
    <div v-for="w in profile.wotw" :key="w.num">
      <a :href="`https://boardgamegeek.com/thread/${w.threadId}`">Wolf of the Week Thread</a> (week {{ w.num }})
    </div>
    <div v-if="!profile.mine"><a href="#" @click.prevent>Send GeekMail</a></div>
  </div>

  <p v-if="!profile.hasProfile && !profile.mine">This player has not created a profile page.</p>

  <template v-else>
    <v-alert v-if="profile.mine" type="info" variant="tonal" density="compact" class="mb-3 intro">
      Welcome {{ name }}. Everything here is optional, and other players see only what you fill in. Use a row's
      pencil to change it.
    </v-alert>

    <v-table class="profile" density="compact">
      <tbody>
        <tr v-for="r in rows" :key="r.key">
          <th>
            <a v-if="r.key === 'mbti'" href="https://en.wikipedia.org/wiki/Myers%E2%80%93Briggs_Type_Indicator">MBTI</a>
            <template v-else>{{ labelOf(r) }}</template>
          </th>
          <td>
            <div class="d-flex align-start ga-1">
              <div class="value flex-grow-1">
                <template v-if="r.kind === 'avatar'">
                  <img v-if="profile.avatar" :src="profile.avatar" alt="" width="64" height="64" />
                  <span v-else class="empty">none</span>
                </template>
                <template v-else-if="isEmpty(valueOf(profile, r))"><span class="empty">-</span></template>
                <template v-else-if="r.kind === 'long'"><span v-html="valueOf(profile, r)" /></template>
                <template v-else-if="r.kind === 'zone'">{{ zoneText(profile.timeZone!) }}</template>
                <template v-else-if="r.kind === 'gender'">{{ profile.gender === 'M' ? 'Male' : 'Female' }}</template>
                <template v-else-if="r.kind === 'number'">{{ profile.maxMessages === 0 ? 'All' : profile.maxMessages }}</template>
                <template v-else-if="r.kind === 'color'">
                  <span class="swatch" :style="{ background: profile.chatColor! }" />
                  <span :style="{ color: profile.chatColor! }">{{ profile.chatColor }}</span>
                </template>
                <template v-else-if="r.kind === 'date' && profile.mine">{{ profile.birthday }} (age {{ profile.age }})</template>
                <template v-else>{{ valueOf(profile, r) }}</template>
              </div>

              <template v-if="profile.mine">
                <!-- The avatar comes from BGG: its "editor" is the refresh button. -->
                <FieldEditor
                  v-if="r.kind === 'avatar'"
                  what="your avatar"
                  title="Your avatar"
                  :value="null"
                  location="bottom end"
                  width="380"
                  @update:open="(o) => o && (avatarMessage = null)"
                >
                  <template #default="{ close }">
                    <p class="mb-2">
                      Your avatar is your BoardGameGeek avatar. If you've changed it on BGG, refresh it here. It also
                      updates by itself once a day while you're active on the site.
                    </p>
                    <v-btn size="small" variant="outlined" class="mb-2" @click="refreshAvatar">Refresh from BGG</v-btn>
                    <p v-if="avatarMessage" class="mb-2"><b>{{ avatarMessage }}</b></p>
                    <v-btn size="small" variant="text" class="mb-2" @click="close">Close</v-btn>
                  </template>
                </FieldEditor>

                <FieldEditor
                  v-else
                  :what="`your ${r.label.toLowerCase()}`"
                  :value="editValue(r)"
                  location="bottom end"
                  :width="r.kind === 'long' ? 460 : r.kind === 'color' ? 320 : 360"
                  @save="(v) => save(r, r.kind === 'date' ? isoDate(v) : v)"
                >
                  <template #default="{ model }">
                    <v-text-field v-if="r.kind === 'text'" v-model="model.value" :label="r.label" :counter="r.max" :maxlength="r.max" autofocus />
                    <v-textarea v-else-if="r.kind === 'long'" v-model="model.value" :label="r.label" rows="3" auto-grow max-rows="10" counter="2000" maxlength="2000" autofocus />
                    <v-date-input
                      v-else-if="r.kind === 'date'"
                      :model-value="model.value"
                      label="Birthday"
                      input-format="yyyy-mm-dd"
                      :max="today"
                      clearable
                      hint="Others see only your age."
                      persistent-hint
                      @update:model-value="(d: unknown) => (model.value = isoDate(d))"
                    />
                    <v-select
                      v-else-if="r.kind === 'gender'"
                      v-model="model.value"
                      label="Gender"
                      :items="[{ value: null, title: '(not shown)' }, { value: 'M', title: 'Male' }, { value: 'F', title: 'Female' }]"
                    />
                    <v-select v-else-if="r.kind === 'zone'" v-model="model.value" label="Time zone" :items="[{ value: null, title: '(not shown)' }, ...zoneItems]" />
                    <v-number-input
                      v-else-if="r.kind === 'number'"
                      :model-value="Number(model.value ?? 0)"
                      label="New chat posts shown at once"
                      :min="0"
                      :max="100000"
                      hint="0 shows them all."
                      persistent-hint
                      control-variant="stacked"
                      @update:model-value="(n: number) => (model.value = n)"
                    />
                    <template v-else-if="r.kind === 'color'">
                      <v-color-picker
                        :model-value="String(model.value ?? '#000000')"
                        mode="hex"
                        :modes="['hex']"
                        show-swatches
                        :swatches="[['#000000', '#5a3e1b'], ['#8b0000', '#b8860b'], ['#2e6b4f', '#1b5e20'], ['#0d47a1', '#4a148c'], ['#37474f', '#880e4f']]"
                        elevation="0"
                        width="288"
                        @update:model-value="(c: string) => (model.value = c.slice(0, 7))"
                      />
                      <p class="mt-1 mb-0 sample" :style="{ color: String(model.value ?? '#000000') }">How your chat lines look</p>
                    </template>
                  </template>
                </FieldEditor>
              </template>
            </div>
          </td>
        </tr>
      </tbody>
    </v-table>
  </template>
</template>

<style scoped>
.links > div {
  padding: 1px 0;
}
.intro {
  max-width: 720px;
}
.profile {
  max-width: 720px;
}
.profile th {
  text-align: start;
  white-space: nowrap;
  vertical-align: top;
  width: 1%;
  padding-top: 6px;
}
.profile td {
  vertical-align: top;
}
.value {
  padding-top: 4px;
  overflow-wrap: anywhere;
}
.empty {
  color: #888;
}
.swatch {
  display: inline-block;
  width: 1em;
  height: 1em;
  border: 1px solid #888;
  vertical-align: -2px;
  margin-right: 4px;
}
.sample {
  font-weight: bold;
}
</style>
