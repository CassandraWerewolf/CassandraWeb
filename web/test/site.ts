// Mounts the site's page frame for tests: the real routes (each page replaced by
// a stand-in that loads /api/data with Pinia Colada and shows its address and
// who the data was for), two test pages that need a login, the page gate and
// the login dialog. Uses fakeApi.ts.
import { PiniaColada, useQuery } from '@pinia/colada'
import { flushPromises, mount } from '@vue/test-utils'
import { Me } from 'cassy-shared/api'
import { apiCall } from 'cassy-shared/client'
import { createPinia } from 'pinia'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { defineComponent, h } from 'vue'
import { createMemoryHistory, useRoute, type RouteRecordRaw } from 'vue-router'
import LoginDialog from '@/components/LoginDialog.vue'
import PageGate from '@/components/PageGate.vue'
import { createSiteRouter, routes } from '@/router'
import { usePrefsStore } from '@/stores/prefs'
import { useUserStore } from '@/stores/user'

/** A page that stands in for every real one: shows its address and who its /api/data was loaded for. */
export const StandInPage = defineComponent({
  setup() {
    const route = useRoute()
    const data = useQuery({ key: ['page'], query: () => apiCall('GET', 'data', undefined, Me.nullable()) })
    return () => h('div', { class: 'stand-in' }, `${route.fullPath} for ${data.data.value === undefined ? '…' : (data.data.value?.name ?? 'nobody')}`)
  },
})

/** Test pages: one needs a login, one staff or admins. */
export const TEST_ROUTES: RouteRecordRaw[] = [
  { path: '/test/members', component: StandInPage, meta: { login: true } },
  { path: '/test/staff', component: StandInPage, meta: { maxLevel: 2 } },
]

/** The site's routes with every page replaced by StandInPage, plus the test routes. */
const standInRoutes = (): RouteRecordRaw[] =>
  routes.map((r) => ('component' in r && r.component ? ({ ...r, component: StandInPage } as RouteRecordRaw) : r)).concat(TEST_ROUTES)

/**
 * Mounts the page frame (page gate and login dialog) at `path`, with the real router, Pinia, Pinia Colada and Vuetify.
 *
 * @param path - The address to start on.
 * @returns The mounted wrapper, router, Pinia, the user store, the page text and an unmount.
 */
export async function mountSite(path: string) {
  const history = createMemoryHistory()
  history.replace(path)
  const pinia = createPinia()
  const router = createSiteRouter(history, standInRoutes())
  const vuetify = createVuetify({ components, directives })
  const Root = defineComponent({ setup: () => () => h('div', [h(PageGate), h(LoginDialog)]) })
  const wrapper = mount(Root, { global: { plugins: [pinia, PiniaColada, router, vuetify] }, attachTo: document.body })
  await router.isReady()
  await flushPromises()
  const user = useUserStore(pinia)
  // As App.vue: saved choices follow the login from the start.
  usePrefsStore(pinia)
  return {
    wrapper,
    router,
    pinia,
    user,
    /** The page area's text. */
    page: () => wrapper.text(),
    unmount: () => wrapper.unmount(),
  }
}

/** The open login dialog's parts (Vuetify puts dialogs at the end of <body>). */
export function dialog() {
  const input = (name: string) => document.querySelector<HTMLInputElement>(`.v-overlay--active input[name="${name}"]`)
  return {
    open: () => document.querySelector('.v-overlay--active input[name="username"]') !== null,
    name: () => input('username'),
    password: () => input('password'),
    error: () => document.querySelector('.v-overlay--active .login-error')?.textContent?.trim() ?? null,
    async logIn(name: string, password: string, remember = false) {
      const n = input('username')!
      const p = input('password')!
      n.value = name
      n.dispatchEvent(new Event('input'))
      p.value = password
      p.dispatchEvent(new Event('input'))
      if (remember) document.querySelector<HTMLInputElement>('.v-overlay--active input[type="checkbox"]')!.click()
      document.querySelector('.v-overlay--active form')!.dispatchEvent(new Event('submit', { cancelable: true }))
      await flushPromises()
      await flushPromises()
    },
  }
}
