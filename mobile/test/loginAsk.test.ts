// The login screen's two links, "New here? Create an account" and "Forgot your
// password?": one sheet in two wordings, one call (POST /api/password-request,
// the mock server's), the name prefilled from the login box, and the server's
// refusals shown word for word.
import { afterEach, describe, expect, it, vi } from 'vitest'
import LoginView from '@/views/LoginView.vue'
import { cleanUp, mountApp, settle } from './mountApp'

afterEach(cleanUp)

/** The open sheet (Vuetify puts it at the end of <body>). */
const sheet = () => document.querySelector<HTMLElement>('.v-overlay--active')

/**
 * Types into an input as a person would (value, then the input event Vue listens to).
 *
 * @param input - the field
 * @param text - what to type
 */
function type(input: HTMLInputElement, text: string) {
  input.value = text
  input.dispatchEvent(new Event('input'))
}

/**
 * Opens the login screen, types a name in the login box, and taps one of the two links.
 *
 * @param link - the link's text
 * @param loginName - typed in the login box first (prefilled into the sheet)
 * @returns the mounted screen
 */
async function openSheet(link: string, loginName = '') {
  const s = await mountApp(LoginView, { loggedIn: false })
  if (loginName) {
    type(s.wrapper.find<HTMLInputElement>('input[autocomplete="username"]').element, loginName)
    await settle()
  }
  const a = s.wrapper.findAll('.links a').find((x) => x.text() === link)
  if (!a) throw new Error(`no "${link}" link`)
  await a.trigger('click')
  await settle()
  return s
}

/**
 * Sends the sheet's form with its button.
 *
 * @param button - the button's text
 */
async function send(button: string) {
  const b = [...sheet()!.querySelectorAll('button')].find((x) => x.textContent?.trim() === button)
  if (!b) throw new Error(`no "${button}" button`)
  b.click()
  await settle()
}

describe("the login screen's account links", () => {
  it('shows both links, and not the old one', async () => {
    const s = await mountApp(LoginView, { loggedIn: false })
    const links = s.wrapper.findAll('.links a').map((a) => a.text())
    expect(links).toContain('New here? Create an account')
    expect(links).toContain('Forgot your password?')
    expect(s.text()).not.toContain('Need a password')
  })

  it('Create an account: its words, the name from the login box, one POST with the trimmed name', async () => {
    const s = await openSheet('New here? Create an account', 'Wolfbane')
    const text = sheet()!.textContent ?? ''
    expect(text).toContain('Create an account')
    expect(text).toContain('Cassandra uses your BoardGameGeek name. Type it and Cassandra sends your password to your BGG GeekMail.')
    const name = sheet()!.querySelector<HTMLInputElement>('input')!
    expect(name.value).toBe('Wolfbane')
    type(name, '  Wolfbane  ')
    await settle()
    await send('Send me a password')
    const posts = s.calls.filter((c) => c.method === 'POST')
    expect(posts).toEqual([{ method: 'POST', path: 'password-request', body: { name: 'Wolfbane' } }])
    expect(sheet()!.textContent).toContain(
      'Your account is ready. Your password is on its way to Wolfbane by BGG GeekMail. It can take a few minutes.',
    )
  })

  it('Forgot your password?: its words, one POST with the trimmed name', async () => {
    const s = await openSheet('Forgot your password?')
    const text = sheet()!.textContent ?? ''
    expect(text).toContain('Forgot your password?')
    expect(text).toContain(
      "Type your BoardGameGeek name and Cassandra sends a new password to your BGG GeekMail. Your old password stops working once it's sent.",
    )
    type(sheet()!.querySelector<HTMLInputElement>('input')!, ' Howl ')
    await settle()
    await send('Send a new password')
    expect(s.calls.filter((c) => c.method === 'POST')).toEqual([{ method: 'POST', path: 'password-request', body: { name: 'Howl' } }])
    expect(sheet()!.textContent).toContain('A new password is on its way to Howl by BGG GeekMail. It can take a few minutes.')
    expect(sheet()!.textContent).not.toContain('Your account is ready')
  })

  it("shows the server's refusal word for word", async () => {
    await openSheet('Forgot your password?', 'Nobody')
    const refusal = 'BGG has no user by that name. Check the spelling.'
    const answer = globalThis.fetch
    vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith('/password-request')
        ? Promise.resolve(Response.json({ error: 'no_bgg_user', message: refusal }, { status: 404 }))
        : answer(input, init),
    )
    await send('Send a new password')
    expect(sheet()!.querySelector('[role="alert"]')?.textContent?.trim()).toBe(refusal)
  })
})
