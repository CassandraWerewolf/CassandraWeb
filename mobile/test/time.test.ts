// BGG clock times (the front page's "18:00") as moments (lib/time.ts).
import { describe, expect, it } from 'vitest'
import { bggClockToday } from '@/lib/time'

describe('bggClockToday', () => {
  it('reads the clock in US Central standard time in winter', () => {
    const winter = Date.parse('2026-12-25T15:00:00Z') // 9 AM in Chicago
    expect(bggClockToday('18:00', winter).toISOString()).toBe('2026-12-26T00:00:00.000Z')
  })

  it('reads it in daylight time in summer', () => {
    const summer = Date.parse('2026-07-04T15:00:00Z')
    expect(bggClockToday('18:00', summer).toISOString()).toBe('2026-07-04T23:00:00.000Z')
  })

  it("uses BGG's date, not UTC's, late in the evening", () => {
    const lateEvening = Date.parse('2026-12-26T04:30:00Z') // 10:30 PM Dec 25 in Chicago
    expect(bggClockToday('09:00', lateEvening).toISOString()).toBe('2026-12-25T15:00:00.000Z')
  })
})
