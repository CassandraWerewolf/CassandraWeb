// Where a touch lands (lib/gestures.ts): the browser's edge in a tab, a wide table
// that scrolls before the pages swipe, and a pull that refreshes only at the top.
// happy-dom has no layout, so each box's sizes and scroll place are set by hand.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { atTop, canScrollSideways, isBrowserEdge } from '@/lib/gestures'

/**
 * A box with these sizes and scroll place (happy-dom lays nothing out).
 * @param size - scrollWidth, clientWidth, scrollLeft and scrollTop to report
 * @param overflowX - its CSS overflow-x
 * @returns the box, inside the page's body
 */
function box(size: { scrollWidth?: number; clientWidth?: number; scrollLeft?: number; scrollTop?: number }, overflowX = 'auto'): HTMLElement {
  const el = document.createElement('div')
  el.style.overflowX = overflowX
  for (const [key, value] of Object.entries(size)) Object.defineProperty(el, key, { value, configurable: true })
  document.body.appendChild(el)
  return el
}

afterEach(() => {
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

describe('isBrowserEdge', () => {
  it('leaves a swipe from either side of a browser tab to the browser', () => {
    vi.stubGlobal('innerWidth', 400)
    expect(isBrowserEdge(10)).toBe(true)
    expect(isBrowserEdge(390)).toBe(true)
    expect(isBrowserEdge(200)).toBe(false)
  })

  it('takes every swipe in the Home Screen app', () => {
    vi.stubGlobal('innerWidth', 400)
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q === '(display-mode: standalone)' }))
    expect(isBrowserEdge(10)).toBe(false)
  })
})

describe('canScrollSideways', () => {
  it('lets a scrolled wide table scroll back before the pages swipe right', () => {
    const table = box({ scrollWidth: 1200, clientWidth: 400, scrollLeft: 250 })
    const cell = table.appendChild(document.createElement('span'))
    expect(canScrollSideways(cell, 30)).toBe(true)
  })

  it('swipes right once the table is at its left end', () => {
    const table = box({ scrollWidth: 1200, clientWidth: 400, scrollLeft: 0 })
    expect(canScrollSideways(table, 30)).toBe(false)
  })

  it('scrolls a table left until its right end', () => {
    expect(canScrollSideways(box({ scrollWidth: 1200, clientWidth: 400, scrollLeft: 0 }), -30)).toBe(true)
    expect(canScrollSideways(box({ scrollWidth: 1200, clientWidth: 400, scrollLeft: 800 }), -30)).toBe(false)
  })

  it('ignores a box that is wide but clips instead of scrolling', () => {
    expect(canScrollSideways(box({ scrollWidth: 1200, clientWidth: 400, scrollLeft: 250 }, 'hidden'), 30)).toBe(false)
  })

  it('swipes on anything that fits', () => {
    expect(canScrollSideways(box({ scrollWidth: 400, clientWidth: 400 }), 30)).toBe(false)
    expect(canScrollSideways(null, 30)).toBe(false)
  })
})

describe('atTop', () => {
  it('is at the top when nothing around the touch is scrolled', () => {
    expect(atTop(box({ scrollTop: 0 }))).toBe(true)
  })

  it('is not when a box around the touch is scrolled down', () => {
    const list = box({ scrollTop: 40 })
    expect(atTop(list.appendChild(document.createElement('p')))).toBe(false)
  })
})
