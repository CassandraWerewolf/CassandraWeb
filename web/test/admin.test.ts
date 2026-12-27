// The admin pages (step 7.7) on the fake API (fakeApi.ts): the menu shows each link only to
// the levels its page allows; the users page filters by the address, never offers your own
// row and sends a level change; the nicknames page lists by player, adds, shows a refusal
// word for word and deletes after asking; the game list links each game.
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { AdminGame, AdminUser, LevelChange, VoteNickname } from 'cassy-shared/api'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { defineComponent, h } from 'vue'
import { createMemoryHistory } from 'vue-router'
import LoginDialog from '@/components/LoginDialog.vue'
import PageGate from '@/components/PageGate.vue'
import PlayerPicker from '@/components/PlayerPicker.vue'
import { createSiteRouter } from '@/router'
import { ADMIN, fakeApi, json, PLAYER, type FakeApi } from './fakeApi'

const users: AdminUser[] = [
  { id: ADMIN.id, name: ADMIN.name, level: 1 },
  { id: 51, name: 'Briar Holt', level: 3 },
  { id: 52, name: 'Gale Morrow', level: 0 },
]
const changes: LevelChange[] = [
  { id: 9, user: { id: 52, name: 'Gale Morrow' }, changedBy: { id: ADMIN.id, name: ADMIN.name }, from: 3, to: 0, at: '2026-12-20T22:05:00.000Z' },
]
const nicknames: VoteNickname[] = [
  { id: 701, nickname: 'zed', user: { id: 51, name: 'Briar Holt' } },
  { id: 702, nickname: 'gale', user: { id: 52, name: 'Gale Morrow' } },
  { id: 703, nickname: 'briar', user: { id: 51, name: 'Briar Holt' } },
]
const games: AdminGame[] = [
  { id: 900, number: 1300, title: 'Alder Hollow', status: 'Finished', threadId: 3990000, start: '2026-01-05T00:00:00.000Z', end: '2026-01-19T00:00:00.000Z' },
  { id: 901, number: null, title: 'Ember Mill', status: 'Sign-up', threadId: null, start: null, end: null },
]

/**
 * The answers the admin pages need, for an admin.
 * @returns the fake API
 */
function adminApi(): FakeApi {
  const api = fakeApi({ me: ADMIN })
  for (const level of ['all', 'privileged', 'admin', 'staff', 'blocked']) {
    api.answers[`GET admin/users?level=${level}`] = level === 'blocked' ? users.filter((u) => u.level === 0) : users
  }
  api.answers['GET admin/level-changes?limit=100'] = changes
  api.answers['PUT admin/users/51/level'] = { from: 3, to: 0, changed: true }
  api.answers['GET admin/vote-nicknames'] = nicknames
  api.answers['POST admin/vote-nicknames'] = () => json(409, { error: 'nickname_taken', message: '"gale" already counts for Gale Morrow.' })
  api.answers['DELETE admin/vote-nicknames/702'] = { ok: true }
  api.answers['GET admin/games'] = games
  return api
}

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
 * Presses a button (in the page or an open editor) by its text.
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
const links = (wrapper: VueWrapper) => wrapper.findAll('main a, .admin-menu a').map((a) => a.text())

describe('the admin pages', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('the menu: admins get every link, staff only theirs, players nothing', async () => {
    adminApi()
    let wrapper = await mountAt('/admin')
    expect(links(wrapper)).toEqual(['Add a BGG user and send them a password', 'Game IDs', 'Users and levels', 'Vote nicknames', 'Automod games', 'Add Wolf of the Week'])
    wrapper.unmount()

    fakeApi({ me: { ...ADMIN, level: 2 } })
    wrapper = await mountAt('/admin')
    expect(links(wrapper)).toEqual(['Add a BGG user and send them a password', 'Add Wolf of the Week'])
    wrapper.unmount()

    fakeApi({ me: { ...ADMIN, level: 2 } })
    wrapper = await mountAt('/admin/users')
    expect(wrapper.text()).toContain('Access Denied')
    wrapper.unmount()

    fakeApi({ me: PLAYER })
    wrapper = await mountAt('/admin')
    expect(wrapper.text()).toContain('Access Denied')
    wrapper.unmount()
  })

  it('users: the filter comes from the address, your own row has no editor, a change is sent', async () => {
    const api = adminApi()
    let wrapper = await mountAt('/admin/users?level=blocked')
    expect(sent(api, 'GET', 'admin/users?level=blocked')).toHaveLength(1)
    wrapper.unmount()

    wrapper = await mountAt('/admin/users')
    expect(wrapper.text()).toContain('Users (3)')
    expect(wrapper.find(`button[aria-label="Change ${ADMIN.name}'s level"]`).exists()).toBe(false)
    expect(wrapper.text()).toContain('you')
    // The record of changes.
    expect(wrapper.find('.changes').text()).toContain('Gale Morrow')

    await wrapper.find('button[aria-label="Change Briar Holt\'s level"]').trigger('click')
    await settle()
    const blocked = wrapper.findAllComponents({ name: 'VRadio' }).find((r) => r.text().startsWith('Blocked'))!
    await blocked.find('input').setValue(true)
    await press(wrapper, 'Save')
    expect(sent(api, 'PUT', 'admin/users/51/level').map((c) => c.body)).toEqual([{ level: 0 }])
    expect(document.body.textContent).toContain('Briar Holt is now Blocked.')
    wrapper.unmount()
  })

  it('nicknames: listed by player, a refusal shown word for word, a delete asks first', async () => {
    const api = adminApi()
    const wrapper = await mountAt('/admin/nicknames')
    const order = wrapper.findAll('tbody tr').map((r) => r.find('td').text())
    expect(order).toEqual(['briar', 'zed', 'gale'])

    await wrapper.find('form input').setValue('Gale')
    wrapper.findComponent(PlayerPicker).vm.$emit('update:modelValue', { id: 51, name: 'Briar Holt' })
    await settle()
    await wrapper.find('form').trigger('submit')
    await settle()
    expect(sent(api, 'POST', 'admin/vote-nicknames').map((c) => c.body)).toEqual([{ userId: 51, nickname: 'Gale' }])
    expect(document.body.textContent).toContain('"gale" already counts for Gale Morrow.')

    await wrapper.find('button[aria-label="Delete gale"]').trigger('click')
    await settle()
    expect(sent(api, 'DELETE', 'admin/vote-nicknames/702')).toHaveLength(0)
    await press(wrapper, 'Delete')
    expect(sent(api, 'DELETE', 'admin/vote-nicknames/702')).toHaveLength(1)
    wrapper.unmount()
  })

  it('game IDs: each game with its id, linked when it has a thread', async () => {
    adminApi()
    const wrapper = await mountAt('/admin/games')
    expect(wrapper.text()).toContain('Games (2)')
    expect(wrapper.find('a[href="/game/3990000"]').text()).toBe('1300) Alder Hollow')
    expect(wrapper.text()).toContain('*) Ember Mill')
    expect(wrapper.text()).toContain('2026-01-19')
    wrapper.unmount()
  })
})
