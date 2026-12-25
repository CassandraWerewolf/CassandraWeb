// The footer's Discord badge (2026-12-25): drawn by the site from GET /api/discord,
// shown only to logged-in players; "Discord" until the count is known. Uses fakeApi.ts.
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import DiscordBadge from '@/components/DiscordBadge.vue'
import { fakeApi, PLAYER } from './fakeApi'

async function mountBadge() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(DiscordBadge, { global: { plugins: [pinia, PiniaColada, createVuetify({ components, directives })] } })
  await flushPromises()
  return wrapper
}

describe('the Discord badge', () => {
  it('shows the count the server gives, with no outside image', async () => {
    fakeApi({ me: PLAYER })
    const w = await mountBadge()
    expect(w.text()).toBe('chat24 online')
    expect(w.attributes('aria-label')).toBe('Discord chat: 24 online')
    expect(w.find('img').exists()).toBe(false)
  })

  it('says "Discord" while the count is unknown', async () => {
    const api = fakeApi({ me: PLAYER })
    api.discord = null
    const w = await mountBadge()
    expect(w.text()).toBe('chatDiscord')
  })
})
