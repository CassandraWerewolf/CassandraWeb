// "Open the full site" (the Settings drawer, the login screen, the Games tab)
// goes to the app's own Full site tab, so the player stays in the installed app:
// showSite (src/lib/siteFrame.ts) and the tab's route, open to the logged out.
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { showSite, siteStart } from '@/lib/siteFrame'

const Blank = defineComponent({ render: () => null })

/** A router with two tabs and a screen of its own, as the app's. */
function testRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: Blank, meta: { tab: true } },
      { path: '/site', component: Blank, meta: { tab: true, public: true } },
      { path: '/login', component: Blank, meta: { public: true } },
    ],
  })
}

beforeEach(() => {
  siteStart.value = '/'
})

describe('showSite', () => {
  it('from another tab: replaces it, as the pill does', async () => {
    const router = testRouter()
    await router.push('/')
    const replace = vi.spyOn(router, 'replace')
    await showSite(router)
    expect(replace).toHaveBeenCalledWith('/site')
    expect(router.currentRoute.value.path).toBe('/site')
  })

  it('from a screen of its own (the login screen): a step forward, so Back returns there', async () => {
    const router = testRouter()
    await router.push('/login')
    const push = vi.spyOn(router, 'push')
    await showSite(router)
    expect(push).toHaveBeenCalledWith('/site')
  })

  it('keeps the page the tab is on, unless a page is asked for', async () => {
    const router = testRouter()
    await router.push('/')
    await showSite(router)
    expect(siteStart.value).toBe('/')
    await router.push('/')
    await showSite(router, '/password')
    expect(siteStart.value).toBe('/password') // the frame isn't open in a test: it opens there
  })
})

describe("the Full site tab's route", () => {
  it('is open to the logged out, as the site is', async () => {
    setActivePinia(createPinia())
    const { default: router } = await import('@/router')
    expect(router.getRoutes().find((r) => r.path === '/site')?.meta).toMatchObject({ tab: true, public: true })
  })
})
