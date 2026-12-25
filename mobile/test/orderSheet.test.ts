// The order sheet (GameActionSheet.vue) against the mock server's seats
// (src/mock/data.ts seatOrders): which fields show for each role, what a
// "Give order" sends, and the locked, no-actions and day kill victim cases.
import { afterEach, describe, expect, it } from 'vitest'
import GameActionSheet from '@/components/GameActionSheet.vue'
import { cleanUp, mountApp, settle } from './mountApp'

afterEach(cleanUp)

/** The open sheet's text (Vuetify puts it at the end of <body>). */
const sheet = () => document.querySelector('.v-overlay--active')?.textContent ?? ''

/**
 * A button or chip in the open sheet, by its text.
 *
 * @param text - its text, trimmed
 * @param selector - what to look among
 * @returns the element
 */
function find(text: string, selector = 'button, .v-chip'): HTMLElement {
  const all = [...document.querySelectorAll<HTMLElement>(`.v-overlay--active ${selector}`)]
  const el = all.find((e) => e.textContent?.trim() === text)
  if (!el) throw new Error(`no "${text}" among ${all.map((e) => e.textContent?.trim()).join(' | ')}`)
  return el
}

/**
 * Opens the sheet for one game.
 *
 * @param gameId - a game with a seat in the mock
 * @returns the mounted sheet
 */
const open = (gameId: number) => mountApp(GameActionSheet, { props: { modelValue: true, gameId } })

describe('the order sheet', () => {
  it("a group's two actions: living targets, no note, the Mod chat ticked, and what Give order sends", async () => {
    const s = await open(2101)
    const text = sheet()
    expect(text).toContain('Day 3 · The Haunting of Hollow Creek')
    expect(text).toContain('In effect')
    expect(text).toMatch(/Kill\s*→ Maple/)
    expect(text).toContain('Shared with Wolves')
    expect(text).toContain('(living players)')
    expect(text).not.toContain('Today\'s day kill victim') // living targets only
    expect(document.querySelector('.v-overlay--active textarea')).toBeNull() // no note for this role
    const ticked = [...document.querySelectorAll<HTMLInputElement>('.v-overlay--active input[type=checkbox]')].map((c) => c.checked)
    expect(ticked).toEqual([false, true]) // Wolf Den, Mod chat - Todd

    find('Recruit').click()
    await settle()
    expect(find('Give order').hasAttribute('disabled')).toBe(true) // a target first
    find('Owlbear').click()
    await settle()
    find('Give order').click()
    await settle()
    const post = s.calls.find((c) => c.method === 'POST')
    expect(post?.path).toBe('games/2101/orders')
    expect(post?.body).toMatchObject({ action: 'Recruit', rooms: [502] })
    expect(typeof (post?.body as { target: unknown }).target).toBe('number')
    expect(sheet()).toContain('Order recorded: Recruit → Owlbear')
  })

  it('locked for dawn: no form, and the unlock button', async () => {
    await open(2095)
    expect(sheet()).toContain('Locked for dawn')
    expect(sheet()).not.toContain('Give order')
    expect(sheet()).toContain('Unlock my orders')
  })

  it('no actions this phase: says so, and still offers the lock', async () => {
    await open(2098)
    expect(sheet()).toContain('Your role has no orders to give this phase.')
    expect(sheet()).toContain("I'm ready for dawn: lock")
  })

  it("dead targets by day: today's day kill victim as a choice, and a note", async () => {
    const s = await open(2107)
    expect(sheet()).toContain('(dead players)')
    expect(sheet()).toContain("Today's day kill victim")
    expect(document.querySelector('.v-overlay--active textarea')).not.toBeNull()
    find("Today's day kill victim").click()
    await settle()
    find('Give order').click()
    await settle()
    expect(s.calls.find((c) => c.method === 'POST')?.body).toMatchObject({ action: 'Resurrect', daykillVictim: true })
  })
})
