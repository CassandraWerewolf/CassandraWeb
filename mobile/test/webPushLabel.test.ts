// The name a new device gets on the Notifications screen (lib/webPush.ts label()),
// from the browser's own description of itself.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { pushBrowser } from '@/lib/webPush'

/** Names the device a browser with this description and touch screen would be. */
function labelFor(userAgent: string, maxTouchPoints: number): string {
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints })
  return pushBrowser().label()
}

describe('device names', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('an iPhone is an iPhone, though it says "like Mac OS X" and has a touch screen', () => {
    const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1'
    expect(labelFor(ua, 5)).toBe('Safari on iPhone')
  })

  it('an iPad that reports itself as a Mac is an iPad; a Mac without touch is a Mac', () => {
    const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Safari/605.1.15'
    expect(labelFor(ua, 5)).toBe('Safari on iPad')
    expect(labelFor(ua, 0)).toBe('Safari on Mac')
  })
})
