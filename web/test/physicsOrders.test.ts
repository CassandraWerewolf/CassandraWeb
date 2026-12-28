// The physics order screens (step 5b) on the fake API (fakeApi.ts): the players' form under
// the game orders (PhysicsOrders.vue: where you are, moves left, when orders run; a move,
// a pick-up, keeping, passing or dropping what you hold; the server's refusal word for
// word) and the moderators' read-only Orders tab of the physics page (OrdersListTab.vue).
import { PiniaColada } from '@pinia/colada'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import type { PhysicsMe, PhysicsOrders } from 'cassy-shared/api'
import { createPinia } from 'pinia'
import { afterEach, describe, expect, it } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import type { Component } from 'vue'
import PhysicsOrdersForm from '@/components/chat/PhysicsOrders.vue'
import OrdersListTab from '@/components/physics/OrdersListTab.vue'
import { chatTime } from '@/lib/chat'
import { fakeApi, json, PLAYER, type FakeApi } from './fakeApi'

const GAME = 902
const ME = `games/${GAME}/physics/me`
const MOVE = `games/${GAME}/physics/orders/move`
const ITEMS = `games/${GAME}/physics/orders/items`
const NEXT = '2026-12-27T21:00:00.000Z'

/**
 * A seat standing in the Great Hall with two exits, a lantern lying there, and a key and a letter in hand.
 * @param over - fields to change
 * @returns the form the server answers
 */
const meForm = (over: Partial<PhysicsMe> = {}): PhysicsMe => ({
  seat: 1,
  location: { id: 1, name: 'Great Hall', description: '<p>A cold fireplace.</p>' },
  movesUsed: 1,
  moveLimit: 3,
  itemLimit: null,
  exits: [
    { id: 11, name: 'North door' },
    { id: 12, name: 'Trapdoor' },
  ],
  itemsHere: [{ id: 101, name: 'Lantern', mobility: 'mobile' }],
  myItems: [
    { id: 201, name: 'Brass key', mobility: 'mobile', description: null },
    { id: 202, name: 'Sealed letter', mobility: 'nonphys', description: null },
  ],
  seats: [
    { id: 2, name: 'Bram', here: true },
    { id: 3, name: 'Cora', here: false },
  ],
  moveOrder: null,
  itemOrders: [],
  schedule: [{ type: 'movement', frequency: 'hourly', next: NEXT }],
  ...over,
})

/** A waiting order's answer (the game runs orders on a schedule). */
const waiting = { order: 9, processed: false, outcome: null, message: null }

/**
 * The fake API with the player's form.
 * @param me - the form the server answers
 * @returns the fake API
 */
function physicsApi(me: PhysicsMe): FakeApi {
  const api = fakeApi({ me: PLAYER })
  api.answers[`GET ${ME}`] = me
  api.answers[`POST ${MOVE}`] = waiting
  return api
}

/**
 * Mounts a component with the site's plugins.
 * @param c - the component
 * @param props - its props
 * @returns the mounted component
 */
async function mountIt(c: Component, props: Record<string, unknown>) {
  const wrapper = mount(c, { props, global: { plugins: [createPinia(), PiniaColada, createVuetify({ components, directives })] }, attachTo: document.body })
  await settle()
  return wrapper
}
/** Lets fetches, queries and renders finish. */
async function settle() {
  for (let i = 0; i < 8; i++) {
    await flushPromises()
    await new Promise((r) => setTimeout(r, 0))
  }
}
const sent = (api: FakeApi, method: string, path: string) => api.calls.filter((c) => c.method === method && c.path === path)
/**
 * A button by its text.
 * @param w - the mounted component
 * @param text - the button's text
 * @returns the button
 */
function button(w: VueWrapper, text: string) {
  const b = w.findAllComponents({ name: 'VBtn' }).find((x) => x.text() === text)
  expect(b, `no button "${text}"`).toBeDefined()
  return b!
}
/**
 * Clicks a button by its text and lets it finish.
 * @param w - the mounted component
 * @param text - the button's text
 */
async function press(w: VueWrapper, text: string) {
  await button(w, text).trigger('click')
  await settle()
}
/**
 * The names a pass picker offers.
 * @param w - the mounted component
 * @param item - the item's name
 * @returns the names, without the "Choose a player" line
 */
const passNames = (w: VueWrapper, item: string) =>
  w.findAll(`select[aria-label="Pass ${item} to"] option`).map((o) => o.text()).filter((t) => t !== 'Choose a player')
/**
 * One held item's block.
 * @param w - the mounted component
 * @param item - the item's name
 * @returns its block
 */
const held = (w: VueWrapper, item: string) => w.findAll('.held').find((d) => d.text().includes(item))!

describe("the players' physics orders", () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('shows nothing for a seat that stands nowhere and holds nothing', async () => {
    physicsApi(meForm({ location: null, exits: [], itemsHere: [], myItems: [] }))
    const w = await mountIt(PhysicsOrdersForm, { gameId: GAME })
    expect(w.text()).toBe('')
    w.unmount()
  })

  it('shows where you are, the moves left and when orders are carried out', async () => {
    physicsApi(meForm())
    const w = await mountIt(PhysicsOrdersForm, { gameId: GAME })
    const text = w.text()
    expect(text).toContain('You are in Great Hall.')
    expect(text).toContain('A cold fireplace.')
    expect(text).toContain('Moves left: 2 of 3')
    expect(text).toContain(`Move orders: every hour (next ${chatTime(NEXT)} BGG time)`)
    expect(text).toContain('Item orders: when the moderator carries them out')
    w.unmount()
  })

  it('sends a move through the exit picked, and says it is in', async () => {
    const api = physicsApi(meForm())
    const w = await mountIt(PhysicsOrdersForm, { gameId: GAME })
    expect(button(w, 'Submit').attributes('disabled')).toBeDefined()
    await w.find('select[aria-label="Exit to move through"]').setValue('12')
    await press(w, 'Submit')
    expect(sent(api, 'POST', MOVE)[0]?.body).toEqual({ exit: 12 })
    expect(w.text()).toContain('Your move order is in.')
    w.unmount()
  })

  it('says "You moved." when the game carries moves out at once', async () => {
    const api = physicsApi(meForm())
    api.answers[`POST ${MOVE}`] = { order: 9, processed: true, outcome: 'done', message: null }
    const w = await mountIt(PhysicsOrdersForm, { gameId: GAME })
    await w.find('select[aria-label="Exit to move through"]').setValue('11')
    await press(w, 'Submit')
    expect(w.text()).toContain('You moved.')
    w.unmount()
  })

  it("can't send the move order already given again, only another exit", async () => {
    physicsApi(meForm({ moveOrder: { id: 7, exit: 11, exitName: 'North door' } }))
    const w = await mountIt(PhysicsOrdersForm, { gameId: GAME })
    expect(w.text()).toContain('Your move order: through North door')
    expect(button(w, 'Submit').attributes('disabled')).toBeDefined()
    await w.find('select[aria-label="Exit to move through"]').setValue('12')
    expect(button(w, 'Submit').attributes('disabled')).toBeUndefined()
    w.unmount()
  })

  it('picks up an item lying here', async () => {
    const api = physicsApi(meForm())
    api.answers[`POST ${ITEMS}`] = { results: [{ item: 101, kind: 'pickup', order: 8, canceled: false, outcome: null, message: null }] }
    const w = await mountIt(PhysicsOrdersForm, { gameId: GAME })
    await press(w, 'Pick up')
    expect(sent(api, 'POST', ITEMS)[0]?.body).toEqual({ orders: [{ item: 101, kind: 'pickup' }] })
    expect(w.text()).toContain('Your pick-up order is in.')
    w.unmount()
  })

  it('passes a non-physical item to anyone living, anything else only to those here', async () => {
    physicsApi(meForm())
    const w = await mountIt(PhysicsOrdersForm, { gameId: GAME })
    expect(passNames(w, 'Sealed letter')).toEqual(['Bram', 'Cora'])
    expect(passNames(w, 'Brass key')).toEqual(['Bram'])
    w.unmount()
  })

  it('sends only the items whose order changed', async () => {
    const api = physicsApi(
      meForm({ itemOrders: [{ id: 6, item: 202, itemName: 'Sealed letter', kind: 'pass', target: 3, targetName: 'Cora' }] }),
    )
    api.answers[`POST ${ITEMS}`] = { results: [{ item: 201, kind: 'drop', order: 8, canceled: false, outcome: null, message: null }] }
    const w = await mountIt(PhysicsOrdersForm, { gameId: GAME })
    // Nothing changed yet: the letter's pass to Cora is already in.
    expect(button(w, 'Submit item orders').attributes('disabled')).toBeDefined()
    await held(w, 'Brass key').find('input[type="radio"][value="drop"]').setValue(true)
    await press(w, 'Submit item orders')
    expect(sent(api, 'POST', ITEMS)[0]?.body).toEqual({ orders: [{ item: 201, kind: 'drop' }] })
    expect(w.text()).toContain('Your item orders are in.')
    w.unmount()
  })

  it("shows the server's refusal word for word", async () => {
    const api = physicsApi(meForm())
    const message = "That exit doesn't lead from where your seat stands."
    api.answers[`POST ${MOVE}`] = () => json(409, { error: 'bad_exit', message })
    const w = await mountIt(PhysicsOrdersForm, { gameId: GAME })
    await w.find('select[aria-label="Exit to move through"]').setValue('12')
    await press(w, 'Submit')
    expect(w.find('.err').text()).toBe(message)
    w.unmount()
  })
})

describe("the moderators' Orders tab", () => {
  afterEach(() => {
    document.body.innerHTML = ''
  })

  const LIST = `GET games/${GAME}/physics/orders`
  const orders: PhysicsOrders = {
    moves: [
      { id: 1, seat: 1, seatName: 'Ann', sentBy: 'Ann', status: 'active', time: '2026-12-27T20:00:00Z', exit: 11, exitName: 'North door', outcome: null },
      { id: 2, seat: 2, seatName: 'Bram', sentBy: 'Bram', status: 'processed', time: '2026-12-27T18:00:00Z', exit: 12, exitName: 'Trapdoor', outcome: 'no_key' },
    ],
    items: [
      { id: 3, seat: 1, seatName: 'Ann', sentBy: 'Ann', status: 'active', time: '2026-12-27T20:05:00Z', item: 202, itemName: 'Sealed letter', kind: 'pass', target: 3, targetName: 'Cora', outcome: null },
    ],
  }

  it('lists move and item orders, the waiting ones in bold', async () => {
    const api = fakeApi({ me: PLAYER })
    api.answers[LIST] = orders
    const w = await mountIt(OrdersListTab, { game: GAME })
    const rows = w.findAll('tbody tr')
    expect(rows.map((r) => r.findAll('td').map((c) => c.text()).slice(1))).toEqual([
      ['Ann', 'Ann', 'Move through North door', 'Waiting', ''],
      ['Bram', 'Bram', 'Move through Trapdoor', 'Carried out', 'No key for that exit'],
      ['Ann', 'Ann', 'Pass Sealed letter to Cora', 'Waiting', ''],
    ])
    expect(rows.map((r) => r.classes('waiting'))).toEqual([true, false, true])
    w.unmount()
  })

  it('says "None yet." when there are no orders', async () => {
    const api = fakeApi({ me: PLAYER })
    api.answers[LIST] = { moves: [], items: [] }
    const w = await mountIt(OrdersListTab, { game: GAME })
    expect(w.findAll('p').filter((p) => p.text() === 'None yet.')).toHaveLength(2)
    expect(w.find('table').exists()).toBe(false)
    w.unmount()
  })
})
