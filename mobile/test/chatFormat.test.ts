// Editing your own message puts it back as typed (lib/chatFormat.ts, typedText).
import { describe, expect, it } from 'vitest'
import { chatMarkup } from 'cassy-shared/chat'
import { typedText } from '@/lib/chatFormat'

describe('typedText', () => {
  it('leaves plain text alone', () => {
    expect(typedText('Hello there')).toBe('Hello there')
  })

  it('turns tags back into markers and br into line breaks', () => {
    expect(typedText('<b>bold</b> <i>it</i> <u>under</u> <strike>gone</strike><br>next')).toBe('**bold** *it* __under__ ~~gone~~\nnext')
  })

  it('keeps a mention as its text, and decodes entities', () => {
    expect(typedText('Hi <span class="mention">@Fang</span> &amp; all')).toBe('Hi @Fang & all')
  })

  it('round-trips through the markup', () => {
    const typed = '**Vote** for *Howl*\n__now__'
    expect(typedText(chatMarkup(typed))).toBe(typed)
  })
})
