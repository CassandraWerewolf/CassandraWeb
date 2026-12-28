// The menu's search boxes (step 7.0) ask the server as you type, a moment after
// the last key, and a game with no BGG thread can't be chosen. Uses fakeApi.ts.
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { createMemoryHistory } from 'vue-router'
import SiteMenu from '@/components/SiteMenu.vue'
import { gameChoices } from '@/lib/search'
import { createSiteRouter } from '@/router'
import { fakeApi } from './fakeApi'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function mountMenu() {
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createSiteRouter(createMemoryHistory())
  const wrapper = mount(SiteMenu, {
    global: { plugins: [pinia, PiniaColada, router, createVuetify({ components, directives })] },
    attachTo: document.body,
  })
  await router.push('/')
  await flushPromises()
  await wrapper.find('a[href="#"]').trigger('click') // "Search"
  await flushPromises()
  return { wrapper, router }
}

async function type(input: HTMLInputElement, text: string) {
  input.focus()
  input.value = text
  input.dispatchEvent(new Event('input'))
  await wait(400)
  await flushPromises()
}

describe('the menu search', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('links to Help, not to the BGG forum', async () => {
    fakeApi()
    const { wrapper } = await mountMenu()
    expect(wrapper.find('a[href="/help"]').text()).toBe('Help')
    expect(wrapper.text()).not.toContain('BGG WW Forum')
    wrapper.unmount()
  })

  it('shows only Stats, Games and Profile (Social waits for January)', async () => {
    fakeApi()
    const { wrapper } = await mountMenu()
    expect(wrapper.text()).toContain('Player:')
    expect(wrapper.text()).toContain('Game:')
    expect(wrapper.text()).not.toContain('Social')
    wrapper.unmount()
  })

  it('asks for players once typing pauses, and not for one letter', async () => {
    const api = fakeApi()
    api.search.players = [{ id: 7, name: 'Beowulf' }]
    const { wrapper } = await mountMenu()
    const [playerBox] = wrapper.findAll('input')
    await type(playerBox!.element as HTMLInputElement, 'B')
    expect(api.calls.some((c) => c.path.startsWith('search/players'))).toBe(false)
    await type(playerBox!.element as HTMLInputElement, 'Be')
    expect(api.calls.filter((c) => c.path.startsWith('search/players')).map((c) => c.path)).toEqual(['search/players?q=Be'])
    expect(document.body.textContent).toContain('Beowulf')
    wrapper.unmount()
  })

  it("finds games by title or number; one without a BGG thread can't be chosen", async () => {
    const api = fakeApi()
    api.search.games = [
      { id: 1, number: 1200, title: 'Moon Village', threadId: 3333, status: 'Finished' },
      { id: 2, number: null, title: 'Moon Base', threadId: null, status: 'Scheduled' },
    ]
    const { wrapper } = await mountMenu()
    const gameBox = wrapper.find('input[placeholder="Title or number"]')
    await type(gameBox.element as HTMLInputElement, 'Moon')
    expect(api.calls.some((c) => c.path === 'search/games?q=Moon')).toBe(true)
    // Vuetify draws only the rows that fit; happy-dom has no height, so check the first row here
    // and the whole list through gameChoices.
    expect(document.querySelector('.site-menu-list .v-list-item')?.textContent?.trim()).toBe('1200) Moon Village')
    expect(gameChoices(api.search.games)).toEqual([
      { title: '1200) Moon Village', value: 1, props: { disabled: false } },
      { title: 'Moon Base (no BGG thread yet)', value: 2, props: { disabled: true } },
    ])
    wrapper.unmount()
  })
})
