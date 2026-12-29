// The automod pages (step 10) on the fake API (fakeApi.ts): the template list links each
// template and needs a login; a template's owner edits it in Edit mode (the rule set is
// saved, a misspelled placeholder is a "must fix" problem, the preview fills the deadlines)
// while anyone else reads it; its games link to their pages; the start form sends no thread
// when the box is empty and shows the server's limit refusal word for word; the admin page
// is level 1 only.
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { AmAdminGames, AmStartable, AmTemplate, AmTemplateList } from 'cassy-shared/api'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { defineComponent, h } from 'vue'
import { createMemoryHistory } from 'vue-router'
import LoginDialog from '@/components/LoginDialog.vue'
import PageGate from '@/components/PageGate.vue'
import { createSiteRouter } from '@/router'
import { ADMIN, fakeApi, json, PLAYER, type FakeApi } from './fakeApi'

const list: AmTemplateList = [
  { id: 101, name: 'Basic 9', ownerId: ADMIN.id, ownerName: ADMIN.name, players: 9, mode: 'Active', games: 2 },
  { id: 104, name: 'Mason Village 13', ownerId: PLAYER.id, ownerName: PLAYER.name, players: 13, mode: 'Edit', games: 0 },
]

/**
 * A template as the API sends it.
 * @param over - fields to change
 * @returns the template
 */
const template = (over: Partial<AmTemplate> = {}): AmTemplate => ({
  id: 104,
  ownerId: PLAYER.id,
  ownerName: PLAYER.name,
  name: 'Mason Village 13',
  description: '<p>Masons know each other.</p>',
  players: 13,
  playerSets: [13],
  roleReveal: true,
  randomN0: false,
  priest: 'none',
  randomTinker: false,
  randomWhiteHat: false,
  ruleset: 'Dusk is at {{dusk}}. Dawn is at {{dawns}}.',
  mode: 'Edit',
  roles: [],
  games: [],
  can: { edit: true, copyRoles: true, delete: true, modes: [], start: false },
  ...over,
})

const startable: AmStartable = [{ id: 101, name: 'Basic 9', ownerName: ADMIN.name, players: 9, mode: 'Active', description: '<p>Nine players.</p>' }]

const adminGames: AmAdminGames = [
  {
    id: 900,
    title: 'Auto-mod: Moonrise',
    threadId: 3990101,
    status: 'Sign-up',
    phase: 'day',
    day: 0,
    state: 'signup',
    deadline: null,
    template: { id: 101, name: 'Basic 9' },
    wait: null,
    stuck: false,
    log: [{ at: '2026-12-26T18:00:00.000Z', step: 'created', message: 'Made from Lanterns by Mirefield.' }],
  },
]

/**
 * Mounts the site (gate, login dialog, real pages) at an address.
 * @param path - the address to open
 * @returns the mounted site
 */
async function mountAt(path: string) {
  const history = createMemoryHistory()
  history.replace(path)
  const router = createSiteRouter(history)
  const Root = defineComponent({ setup: () => () => h('div', [h(PageGate), h(LoginDialog)]) })
  const wrapper = mount(Root, {
    global: { plugins: [createPinia(), PiniaColada, router, createVuetify({ components, directives, defaults: { VDataTable: { itemsPerPage: -1 } } })] },
    attachTo: document.body,
  })
  await router.isReady()
  await settle()
  return wrapper
}
/** Lets fetches, queries and renders finish. */
async function settle() {
  for (let i = 0; i < 6; i++) {
    await flushPromises()
    await new Promise((r) => setTimeout(r, 0))
  }
}
/**
 * Presses a button by its text.
 * @param wrapper - the mounted site
 * @param text - the button's text
 */
async function press(wrapper: VueWrapper, text: string) {
  const button = wrapper.findAllComponents({ name: 'VBtn' }).find((b) => b.text() === text)
  expect(button, `no button "${text}"`).toBeDefined()
  await button!.trigger('click')
  await settle()
}
const sent = (api: FakeApi, method: string, path: string) => api.calls.filter((c) => c.method === method && c.path === path)

describe('the automod pages', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('the template list: each template links to its page; logged out it asks for a login', async () => {
    let api = fakeApi({ me: PLAYER })
    api.answers['GET automod/templates'] = list
    let wrapper = await mountAt('/automod')
    const names = wrapper.findAll('a').filter((a) => a.text() === 'Basic 9' || a.text() === 'Mason Village 13')
    expect(names.map((a) => a.attributes('href'))).toEqual(['/automod/template/101', '/automod/template/104'])
    expect(wrapper.find('a[href="/automod/new"]').exists()).toBe(true)
    wrapper.unmount()

    api = fakeApi({ me: null })
    wrapper = await mountAt('/automod')
    expect(wrapper.text()).toContain('Login Required')
    expect(sent(api, 'GET', 'automod/templates')).toHaveLength(0)
  })

  it("the owner's template in Edit mode: a misspelled placeholder must be fixed, the preview fills the deadlines, the rule set is saved", async () => {
    const api = fakeApi({ me: PLAYER })
    api.answers['GET automod/templates/104'] = template()
    api.answers['PUT automod/templates/104/ruleset'] = { ok: true }
    const wrapper = await mountAt('/automod/template/104')
    expect(wrapper.text()).toContain('Must fix before it can leave Edit mode')
    expect(wrapper.text()).toContain("{{dawns}} isn't a placeholder: use {{dusk}}, {{dawn}} or {{tiebreaker}}.")
    expect(wrapper.find('.preview').text()).toContain('Dusk is at 4:00 PM BGG time.')
    expect(wrapper.text()).toContain('Add a role')

    await wrapper.find('textarea.ruleset, .ruleset textarea').setValue('Dusk is at {{dusk}}. Dawn is at {{dawn}}.')
    await settle()
    await press(wrapper, 'Save rule set')
    expect(sent(api, 'PUT', 'automod/templates/104/ruleset').map((c) => c.body)).toEqual([{ ruleset: 'Dusk is at {{dusk}}. Dawn is at {{dawn}}.' }])
  })

  it("someone else's template reads only; its games link to their pages", async () => {
    const api = fakeApi({ me: PLAYER })
    api.answers['GET automod/templates/101'] = template({
      id: 101,
      ownerId: ADMIN.id,
      ownerName: ADMIN.name,
      name: 'Basic 9',
      ruleset: 'Dusk is at {{dusk}}.',
      mode: 'Active',
      games: [
        { id: 900, number: null, title: 'Auto-mod: Moonrise', threadId: 3990101, status: 'Sign-up', winner: null },
        { id: 899, number: null, title: 'Auto-mod: No thread yet', threadId: null, status: 'Sign-up', winner: null },
      ],
      can: { edit: false, copyRoles: false, delete: false, modes: [], start: true },
    })
    const wrapper = await mountAt('/automod/template/101')
    expect(wrapper.text()).toContain('Read only')
    expect(wrapper.text()).not.toContain('Add a role')
    expect(wrapper.find('textarea').exists()).toBe(false)
    expect(wrapper.find('.games a').attributes('href')).toBe('/game/3990101')
    expect(wrapper.find('.games').text()).toContain('Auto-mod: No thread yet')
    expect(wrapper.findAll('.games a')).toHaveLength(1)
  })

  it('the start form: an empty thread box sends no thread; a limit refusal shows word for word', async () => {
    const api = fakeApi({ me: PLAYER })
    api.answers['GET automod/start'] = startable
    const limit = 'You already have two automod games in Sign-up. You can start another once one of them begins.'
    api.answers['POST automod/games'] = () => json(409, { error: 'am_limit_signup', message: limit })
    const wrapper = await mountAt('/automod/new')
    expect(wrapper.text()).toContain('You can have two automod games in sign-up at a time, and start up to five in any 30 days.')
    wrapper.findComponent({ name: 'VSelect' }).vm.$emit('update:modelValue', 101)
    await wrapper.find('#am-title').setValue('Moonrise')
    await settle()
    await wrapper.find('form').trigger('submit')
    await settle()
    const [call] = sent(api, 'POST', 'automod/games')
    expect(call?.body).toMatchObject({ templateId: 101, title: 'Moonrise', threadId: null, startsWhenFull: true })
    expect(wrapper.text()).toContain(limit)
  })

  it('the start form lists Active templates before Test ones, and the flavor text links to the template', async () => {
    const api = fakeApi({ me: ADMIN })
    api.answers['GET automod/start'] = [{ ...startable[0]!, id: 102, name: 'Alpha', mode: 'Test' }, ...startable]
    const wrapper = await mountAt('/automod/new')
    const select = wrapper.findComponent({ name: 'VSelect' })
    expect(select.props('items')).toMatchObject([
      { value: 101, title: `Basic 9 (9 players, by ${ADMIN.name})`, test: false },
      { value: 102, title: `Alpha (9 players, by ${ADMIN.name})`, test: true },
    ])
    select.vm.$emit('update:modelValue', 101)
    await settle()
    const flavor = wrapper.find('a.description')
    expect(flavor.attributes('href')).toBe('/automod/template/101')
    expect(flavor.text()).toBe('Nine players.')
  })

  it('the admin page: level 1 only; the games still going', async () => {
    let api = fakeApi({ me: ADMIN })
    api.answers['GET admin/automod-games'] = adminGames
    let wrapper = await mountAt('/admin/automod')
    expect(wrapper.text()).toContain('Auto-mod: Moonrise')
    expect(wrapper.find('a[href="/automod/template/101"]').exists()).toBe(true)
    wrapper.unmount()

    api = fakeApi({ me: { ...ADMIN, level: 2 } })
    wrapper = await mountAt('/admin/automod')
    expect(wrapper.text()).toContain('Access Denied')
    expect(sent(api, 'GET', 'admin/automod-games')).toHaveLength(0)
  })
})
