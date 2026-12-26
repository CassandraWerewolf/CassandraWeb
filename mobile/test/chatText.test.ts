// The chat text component shows our own outside pictures (Giphy, Tenor through
// /ext/) and nothing else as an image.
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import ChatText from '../src/components/ChatText.vue'
import { plainText } from '../src/lib/chatFormat'

const OURS = '/ext/media.giphy.com/media/abc/giphy.gif.webp'

describe('ChatText pictures', () => {
  it('shows a rebuilt picture inside its link, lazily', () => {
    const w = mount(ChatText, {
      props: { html: `look <a href="https://media.giphy.com/media/abc/giphy.gif"><img src="${OURS}" alt="" loading="lazy"></a>` },
    })
    const img = w.find('a img')
    expect(img.attributes('src')).toBe(OURS)
    expect(img.attributes('loading')).toBe('lazy')
  })

  it('never shows an image from any other address', () => {
    for (const src of ['https://media.giphy.com/a.gif', '/avatars/1-2.webp', '/ext/a.gif', 'javascript:alert(1)']) {
      expect(mount(ChatText, { props: { html: `x<img src="${src}">` } }).find('img').exists(), src).toBe(false)
    }
  })

  it('reads as [picture] in a one-line preview', () => {
    expect(plainText(`<a href="x"><img src="${OURS}"></a>`)).toBe('[picture]')
  })
})

describe('editing a message with a picture', () => {
  it('gives the picture back as its address', async () => {
    const { typedText } = await import('../src/lib/chatFormat')
    expect(typedText(`look <a href="https://media.giphy.com/media/abc/giphy.gif"><img src="${OURS}"></a>`)).toBe(
      'look https://media.giphy.com/media/abc/giphy.gif',
    )
  })
})
