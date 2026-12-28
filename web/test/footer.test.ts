// The footer's Discord badge (2026-12-25): drawn by the site from GET /api/discord,
// shown only to logged-in players; "Discord" until the count is known. The account links
// by login: Create an Account and Forgot Password only while logged out, Change Password
// only while logged in. Uses fakeApi.ts.
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { createMemoryHistory } from 'vue-router'
import DiscordBadge from '@/components/DiscordBadge.vue'
import SiteFooter from '@/components/SiteFooter.vue'
import { createSiteRouter } from '@/router'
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

/** The footer's links, by their text. */
async function footerLinks() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const wrapper = mount(SiteFooter, { global: { plugins: [pinia, PiniaColada, createSiteRouter(createMemoryHistory()), createVuetify({ components, directives })] } })
  for (let i = 0; i < 4; i++) await flushPromises()
  return wrapper.findAll('a').map((a) => a.text())
}

describe('Help', () => {
  it('is in the footer for everyone', async () => {
    fakeApi({ me: null })
    expect(await footerLinks()).toContain('Help')
    fakeApi({ me: PLAYER })
    expect(await footerLinks()).toContain('Help')
  })
})

describe('the account links', () => {
  it('offer Create an Account and Forgot Password while logged out, Change Password once logged in', async () => {
    fakeApi({ me: null })
    const out = await footerLinks()
    expect(out).toEqual(expect.arrayContaining(['Create an Account', 'Forgot Password']))
    expect(out).not.toContain('Change Password')
    fakeApi({ me: PLAYER })
    const links = await footerLinks()
    expect(links).toContain('Change Password')
    expect(links).not.toContain('Create an Account')
    expect(links).not.toContain('Forgot Password')
  })
})
