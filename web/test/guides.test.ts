// The Help pages: /help and the guides in docs/guides/, each made into HTML at build
// time (markdown.ts). Each guide opens at its own address, /help links to every one,
// a link to another of the site's pages opens in place, links to other repo files open
// on GitHub, and every screenshot a guide shows is in web/public.
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount } from '@vue/test-utils'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { createMemoryHistory, RouterView } from 'vue-router'
import { markdownHtml } from '../markdown'
import { createSiteRouter } from '@/router'
import { fakeApi } from './fakeApi'

const GUIDES = ['customize', 'notifications', 'automod', 'physics'] as const
const DOCS = resolve(process.cwd(), '../docs/guides')

/** Mounts the site's pages at an address. */
async function mountAt(path: string) {
  fakeApi()
  const pinia = createPinia()
  setActivePinia(pinia)
  const router = createSiteRouter(createMemoryHistory())
  await router.push(path)
  const wrapper = mount(RouterView, { global: { plugins: [pinia, PiniaColada, router, createVuetify({ components, directives })] }, attachTo: document.body })
  for (let i = 0; i < 4; i++) await flushPromises()
  return { wrapper, router }
}

describe('the Help pages', () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('/help says hello and links to every guide', async () => {
    const { wrapper } = await mountAt('/help')
    expect(wrapper.find('h1').text()).toBe('Cassandra Help')
    expect(document.title).toBe('Cassandra Help')
    const links = wrapper.findAll('a').map((a) => a.attributes('href'))
    for (const g of [...GUIDES, 'moderators']) expect(links).toContain(`/help/${g}`)
    wrapper.unmount()
  })

  it.each([
    ['customize', 'Customize your layout'],
    ['notifications', 'Notifications'],
    ['automod', 'Automod: games Cassandra moderates herself'],
    ['physics', 'Physics: a guide for moderators'],
  ])('/help/%s shows its guide', async (guide, heading) => {
    const { wrapper } = await mountAt(`/help/${guide}`)
    expect(wrapper.find('h1').text()).toBe(heading)
    wrapper.unmount()
  })

  it('opens a link to another guide in place, and leaves the phone app and other sites to the browser', async () => {
    const { wrapper, router } = await mountAt('/help')
    await wrapper.find('a[href="/help/automod"]').trigger('click', { button: 0 })
    for (let i = 0; i < 4; i++) await flushPromises()
    expect(router.currentRoute.value.path).toBe('/help/automod')
    expect(wrapper.find('h1').text()).toBe('Automod: games Cassandra moderates herself')
    // /m/ is the phone app, not one of this site's pages: the router doesn't take it.
    expect(router.resolve('/m/').matched).toHaveLength(0)
    wrapper.unmount()
  })

  it('has no page for a guide that doesn\'t exist', () => {
    const router = createSiteRouter(createMemoryHistory())
    expect(router.resolve('/help/nope').matched).toHaveLength(0)
    expect(router.resolve('/help/moderators').matched).toHaveLength(1)
  })

  it('the physics guide keeps its tables, and its repo links open on GitHub', async () => {
    const { wrapper } = await mountAt('/help/physics')
    expect(wrapper.findAll('h2').map((h) => h.text())).toContain('Building the world')
    expect(wrapper.findAll('table').length).toBeGreaterThan(0)
    expect(wrapper.find('a[href$="docs/prompts/player-physics-setup.md"]').attributes('href')).toBe(
      'https://github.com/CassandraWerewolf/CassandraWeb/blob/main/docs/prompts/player-physics-setup.md',
    )
    wrapper.unmount()
  })

  it('every screenshot a guide shows is in web/public', () => {
    for (const g of [...GUIDES, 'help']) {
      for (const [, src] of readFileSync(`${DOCS}/${g}.md`, 'utf8').matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)) {
        expect(existsSync(resolve(process.cwd(), `public${src}`)), `${g}.md: ${src}`).toBe(true)
      }
    }
  })

  it('points relative links at GitHub, and leaves the others alone', () => {
    const file = `${process.cwd()}/../docs/guides/x.md`
    const html = markdownHtml('[a](../dev/api.md) [b](https://example.com/) [c](#top) [d](/help/moderators)', file)
    expect(html).toContain('href="https://github.com/CassandraWerewolf/CassandraWeb/blob/main/docs/dev/api.md"')
    expect(html).toContain('href="https://example.com/"')
    expect(html).toContain('href="#top"')
    expect(html).toContain('href="/help/moderators"')
  })
})
