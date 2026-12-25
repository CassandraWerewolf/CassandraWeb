// Mounts one of the app's screens or components for a test: Pinia, Pinia Colada,
// Vuetify and a router, against the mock server (src/mock/server.ts, the same
// fake data as `npm run dev`). Every API call is recorded.
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { vi } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { defineComponent, h, type Component } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import * as db from '@/mock/data'
import { installMockApi } from '@/mock/server'

/** The mock's login (sessionStorage), and its switch for server errors on the three lists. */
export const MOCK_KEYS = { session: 'cassy-mock-session', broken: 'cassy-mock-broken' } as const

/** One API call the page made. */
export interface Call {
  method: string
  /** Under /api/, query string left off. */
  path: string
  /** The JSON body sent, if any. */
  body: unknown
}

let mockFetch: typeof fetch | null = null
/** Requests the mock hasn't answered yet (it answers after 150 ms, as a network would). */
let inflight = 0

/** Lets the loads finish (who you are, then what the screen asks for) and the screen render. */
export async function settle(): Promise<void> {
  for (let i = 0; i < 100; i++) {
    await flushPromises()
    if (inflight === 0 && i > 2) return
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

/**
 * Mounts a component and waits for its loads.
 *
 * @param view - the screen or component
 * @param opts - its props; logged in (default) or out; whether fetch never answers (all but /api/me)
 * @returns the wrapper, every call made, the text and the number of loading placeholders
 */
export async function mountApp(view: Component, opts: { props?: Record<string, unknown>; loggedIn?: boolean; hang?: boolean } = {}) {
  if (!mockFetch) {
    installMockApi()
    mockFetch = window.fetch
  }
  const real = mockFetch
  if (opts.loggedIn !== false) sessionStorage.setItem(MOCK_KEYS.session, String(db.me.id))
  const calls: Call[] = []
  vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input), location.origin).pathname.replace(/^\/api\//, '')
    calls.push({ method: init?.method ?? 'GET', path, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined })
    if (opts.hang && path !== 'me') return new Promise<Response>(() => {})
    inflight++
    return real(input, init).finally(() => inflight--)
  })
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: '/:any(.*)*', component: { render: () => null } }] })
  const Root = defineComponent({ setup: () => () => h(view, opts.props ?? {}) })
  const wrapper = mount(Root, {
    global: { plugins: [createPinia(), PiniaColada, router, createVuetify({ components, directives })] },
    attachTo: document.body,
  })
  await router.isReady()
  await settle()
  return {
    wrapper,
    calls,
    /** The API paths asked for, in order. */
    asked: () => calls.map((c) => c.path),
    text: () => wrapper.text(),
    skeletons: () => wrapper.findAll('.v-skeleton-loader').length,
  }
}

/** Ends a test: the fetch stand-in, the mock's login and switches, and the page. */
export function cleanUp(): void {
  vi.unstubAllGlobals()
  sessionStorage.clear()
  document.body.innerHTML = ''
}
