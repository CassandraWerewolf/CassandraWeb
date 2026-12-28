// Create an Account (/password/request?new) and Forgot Your Password? (/password/request):
// public, one form that sends the trimmed BGG name to POST /api/password-request, shows
// the server's refusal word for word, and on success the name as the server spells it
// (the welcome text only for a new account). The login dialog's two links open them. Real routes, the page gate and the
// fake API (fakeApi.ts).
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount } from '@vue/test-utils'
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
import { fakeApi, json, type FakeApi } from './fakeApi'

/** Mounts the site (gate, login dialog, real pages) at an address. */
async function mountAt(path: string) {
  const history = createMemoryHistory()
  history.replace(path)
  const router = createSiteRouter(history)
  const Root = defineComponent({ setup: () => () => h('div', [h(PageGate), h(LoginDialog)]) })
  const wrapper = mount(Root, {
    global: { plugins: [createPinia(), PiniaColada, router, createVuetify({ components, directives })] },
    attachTo: document.body,
  })
  await router.isReady()
  await settle()
  return { wrapper, router }
}

/** Lets fetches, queries and renders finish. */
async function settle() {
  for (let i = 0; i < 6; i++) {
    await flushPromises()
    await new Promise((r) => setTimeout(r, 0))
  }
}

const requests = (api: FakeApi) => api.calls.filter((c) => c.method === 'POST' && c.path === 'password-request')

describe('Request a Password', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('create an account, logged out: sends the trimmed name and welcomes the new player', async () => {
    const api = fakeApi()
    api.answers['POST password-request'] = { name: 'Alder Fenwick' }
    const { wrapper } = await mountAt('/password/request?new')
    expect(wrapper.find('h1').text()).toBe('Create an Account')
    expect(wrapper.text()).not.toContain('Login Required')
    await wrapper.find('input').setValue('  alder fenwick  ')
    await wrapper.find('form').trigger('submit')
    await settle()
    expect(requests(api).map((c) => c.body)).toEqual([{ name: 'alder fenwick' }])
    const text = wrapper.text()
    expect(text).toContain('Welcome to the Cassandra Werewolf Site')
    expect(text).toContain('A GeekMail has just been sent to Alder Fenwick')
    expect(text).not.toMatch(/liaison|TFang|nolemonplease|Cassy/i)
    wrapper.unmount()
  })

  it('forgot your password: the same call, and only "check your GeekMail" after', async () => {
    const api = fakeApi()
    api.answers['POST password-request'] = { name: 'Alder Fenwick' }
    const { wrapper } = await mountAt('/password/request')
    expect(wrapper.find('h1').text()).toBe('Forgot Your Password?')
    await wrapper.find('input').setValue('Alder Fenwick')
    await wrapper.find('form').trigger('submit')
    await settle()
    expect(requests(api).map((c) => c.body)).toEqual([{ name: 'Alder Fenwick' }])
    expect(wrapper.text()).toContain('A new password is on its way to Alder Fenwick')
    expect(wrapper.text()).not.toContain('Welcome')
    wrapper.unmount()
  })

  it("shows the server's refusal word for word and keeps the name", async () => {
    const api = fakeApi()
    const message = "A password was sent to Alder Fenwick's BGG GeekMail in the last hour. Please check your GeekMail, or try again in 42 minutes."
    api.answers['POST password-request'] = () => json(429, { error: 'throttled', message }, { 'Retry-After': '2520' })
    const { wrapper } = await mountAt('/password/request')
    await wrapper.find('input').setValue('Alder Fenwick')
    await wrapper.find('form').trigger('submit')
    await settle()
    expect(wrapper.text()).toContain(message)
    expect(wrapper.text()).not.toContain('Welcome')
    expect((wrapper.find('input').element as HTMLInputElement).value).toBe('Alder Fenwick')
    wrapper.unmount()
  })

  it('sends nothing for a blank name', async () => {
    const api = fakeApi()
    const { wrapper } = await mountAt('/password/request')
    await wrapper.find('input').setValue('   ')
    await wrapper.find('form').trigger('submit')
    await settle()
    expect(requests(api)).toEqual([])
    wrapper.unmount()
  })

  it.each([
    ['Create an account', '/password/request?new', 'Create an Account'],
    ['Forgot your password?', '/password/request', 'Forgot Your Password?'],
  ])('the login dialog\'s "%s" link opens its page and closes the dialog', async (text, href, heading) => {
    fakeApi()
    const { wrapper, router } = await mountAt('/password')
    const link = [...document.querySelectorAll<HTMLAnchorElement>('.v-overlay--active a')].find((a) => a.textContent === text)
    expect(link?.getAttribute('href')).toBe(href)
    link!.click()
    await settle()
    expect(router.currentRoute.value.fullPath).toBe(href)
    expect(document.querySelector('.v-overlay--active')).toBeNull()
    expect(wrapper.find('h1').text()).toBe(heading)
    wrapper.unmount()
  })
})
