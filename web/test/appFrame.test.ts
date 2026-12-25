// The main site inside the mobile app's frame (lib/appFrame.ts): when it counts as
// framed by the app, and where link clicks go there.
import { describe, expect, it, vi } from 'vitest'
import { inAppFrame, linkPlace, watchAppFrameLinks } from '@/lib/appFrame'

const ORIGIN = 'https://cassandrawerewolf.com'

/** A stand-in window: its own address, its top window's (or a throwing one: another site), and a document. */
function fakeWindow(top: { origin: string; pathname: string } | 'self' | 'cross') {
  const location = { origin: ORIGIN, pathname: '/' }
  const topLocation = { ...(top === 'self' || top === 'cross' ? location : top), assign: vi.fn() }
  const win = {
    location,
    document: document.implementation.createHTMLDocument('framed'),
    open: vi.fn(),
  } as unknown as Window & { open: ReturnType<typeof vi.fn> }
  const topWin =
    top === 'self'
      ? win
      : top === 'cross'
        ? {
            get location(): never {
              throw new DOMException('Blocked a frame from accessing a cross-origin frame.', 'SecurityError')
            },
          }
        : { location: topLocation }
  Object.assign(win, { self: win, top: topWin })
  return { win, topLocation }
}

describe('inAppFrame', () => {
  it('a page on its own is not framed', () => {
    expect(inAppFrame(fakeWindow('self').win)).toBe(false)
  })
  it('framed by the app (/m/…) on our own site counts', () => {
    expect(inAppFrame(fakeWindow({ origin: ORIGIN, pathname: '/m/site' }).win)).toBe(true)
  })
  it('framed by another page of ours that is not the app does not', () => {
    expect(inAppFrame(fakeWindow({ origin: ORIGIN, pathname: '/game/123' }).win)).toBe(false)
  })
  it('framed by another site (which the page policy refuses anyway) does not, and does not throw', () => {
    expect(inAppFrame(fakeWindow('cross').win)).toBe(false)
  })
})

describe('linkPlace', () => {
  it('our own pages stay in the frame', () => {
    expect(linkPlace(`${ORIGIN}/game/123`, ORIGIN, null)).toBe('frame')
    expect(linkPlace('/player/Juniper', ORIGIN, null)).toBe('frame')
    // A page whose name only starts with "m" is not the app.
    expect(linkPlace(`${ORIGIN}/me/games`, ORIGIN, null)).toBe('frame')
  })
  it('the app opens in the top window, never inside its own frame', () => {
    expect(linkPlace(`${ORIGIN}/m/`, ORIGIN, null)).toBe('top')
    expect(linkPlace(`${ORIGIN}/m`, ORIGIN, null)).toBe('top')
    expect(linkPlace(`${ORIGIN}/m/signups`, ORIGIN, null)).toBe('top')
  })
  it('other sites open in a new tab, unless the link already opens elsewhere', () => {
    expect(linkPlace('https://boardgamegeek.com/thread/1', ORIGIN, null)).toBe('new-tab')
    expect(linkPlace('https://boardgamegeek.com/thread/1', ORIGIN, '_self')).toBe('new-tab')
    expect(linkPlace('https://discord.gg/x', ORIGIN, '_blank')).toBe('frame')
  })
  it('mailto and other kinds of address are left to the browser', () => {
    expect(linkPlace('mailto:someone@example.com', ORIGIN, null)).toBe('frame')
  })
})

describe('watchAppFrameLinks', () => {
  /** A link in the stand-in window's document, clicked; returns whether the click went through. */
  function click(win: Window, href: string, init: MouseEventInit = {}) {
    const a = win.document.createElement('a')
    a.href = href
    a.textContent = 'link'
    win.document.body.append(a)
    const e = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init })
    a.dispatchEvent(e)
    a.remove()
    return !e.defaultPrevented
  }

  it('does nothing outside the app frame', () => {
    const { win } = fakeWindow('self')
    expect(watchAppFrameLinks(win)).toBe(false)
    expect(click(win, 'https://boardgamegeek.com/')).toBe(true)
    expect(win.open).not.toHaveBeenCalled()
  })

  it('in the app frame: another site opens in a new tab, the app in the top window, our pages stay', () => {
    const { win, topLocation } = fakeWindow({ origin: ORIGIN, pathname: '/m/site' })
    expect(watchAppFrameLinks(win)).toBe(true)

    expect(click(win, 'https://boardgamegeek.com/thread/9')).toBe(false)
    expect(win.open).toHaveBeenCalledWith('https://boardgamegeek.com/thread/9', '_blank', 'noopener')

    expect(click(win, `${ORIGIN}/m/signups`)).toBe(false)
    expect(topLocation.assign).toHaveBeenCalledWith(`${ORIGIN}/m/signups`)

    expect(click(win, `${ORIGIN}/game/123`)).toBe(true)
    // A click with a modifier key (open in a new tab yourself) is left alone.
    expect(click(win, 'https://boardgamegeek.com/', { metaKey: true })).toBe(true)
    expect(win.open).toHaveBeenCalledTimes(1)
  })
})
