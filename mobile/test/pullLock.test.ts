// Vuetify's <v-pull-to-refresh> (4.4.2) hides the overflow of everything scrollable
// under the finger once a touch moves down, and gives it back on touchend only. The
// Games tab's sign-up strip stuck: a sideways swipe drifting down locked it, and a
// touch iOS canceled never unlocked it until the next pull (Todd, 2026-12-29). jsdom
// has no layout, so each test marks the element it touches as scrollable, which is
// how Vuetify picks what to lock. Vuetify unlocks when the pull ends (its offset back
// to 0); jsdom keeps the `overflow: hidden` shorthand after that, where a browser
// drops it, so the cancel test checks that the pull ended.
import { nextTick } from 'vue'
import { afterEach, describe, expect, it } from 'vitest'
import HomeView from '@/views/HomeView.vue'
import { cleanUp, mountApp } from './mountApp'

afterEach(cleanUp)

describe('pull to refresh never locks the Games tab', () => {
  it('a swipe on the sign-up strip that drifts down leaves the strip free to scroll', async () => {
    const s = await mountApp(HomeView)
    const strip = s.wrapper.find('.strip .v-slide-group__container')
    expect(strip.exists()).toBe(true)
    const el = strip.element as HTMLElement
    el.style.overflowX = 'scroll'
    await strip.trigger('touchstart', { clientX: 300, clientY: 400 })
    await strip.trigger('touchmove', { clientX: 200, clientY: 420 })
    await nextTick()
    expect(el.getAttribute('style')).not.toContain('hidden')
    await strip.trigger('touchend')
  })

  it('a touch the browser cancels gives the page its scrolling back', async () => {
    const s = await mountApp(HomeView)
    const page = s.wrapper.find('.page')
    const el = page.element as HTMLElement
    el.style.overflowY = 'scroll'
    await page.trigger('touchstart', { clientX: 200, clientY: 100 })
    await page.trigger('touchmove', { clientX: 200, clientY: 120 })
    await nextTick()
    expect(el.getAttribute('style')).toContain('hidden') // Vuetify's lock, while a pull is going
    await page.trigger('touchcancel')
    await nextTick()
    const pull = s.wrapper.find('.v-pull-to-refresh__scroll-container')
    expect(pull.classes()).not.toContain('v-pull-to-refresh__scroll-container--touching')
    expect((pull.element as HTMLElement).style.top).toBe('0px')
  })
})
