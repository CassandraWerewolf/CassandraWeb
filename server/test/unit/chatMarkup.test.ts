// Chat formatting (shared/src/chat/markup.ts): every case of
// bin/test_chat_markup.php, with the same expected results, plus the cases where
// the port has to copy PHP's Unicode rules.
import { chatMarkup } from 'cassy-shared/chat';
import { describe, expect, it } from 'vitest';
import { safeHtml } from '../../src/html/safeHtml.ts';

describe('formatting', () => {
  it.each([
    ['bold', '**Vote: Bob**', '<b>Vote: Bob</b>'],
    ['italic with stars', '*shrug*', '<i>shrug</i>'],
    ['italic with underscores', 'I _really_ think so', 'I <i>really</i> think so'],
    ['strike', '~~Bob~~ Alice', '<strike>Bob</strike> Alice'],
    ['underline', '__Day 3__ begins', '<u>Day 3</u> begins'],
    ['line break', 'one\ntwo', 'one<br>two'],
    ['Windows line break', 'one\r\ntwo', 'one<br>two'],
    ['formatting on two lines', '*nod*\n**yes**', '<i>nod</i><br><b>yes</b>'],
    ['single letter', '*a*', '<i>a</i>'],
    ['two in a line', '*nod* and **yes**', '<i>nod</i> and <b>yes</b>'],
    ['all three', '**bold** *italic* ~~gone~~', '<b>bold</b> <i>italic</i> <strike>gone</strike>'],
    ['italic inside bold', '**a *big* deal**', '<b>a <i>big</i> deal</b>'],
    ['bold and italic', '***both***', '<b><i>both</i></b>'],
    ['bold inside italic', '_a **big** deal_', '<i>a <b>big</b> deal</i>'],
    ['next to punctuation', 'He said (*no*).', 'He said (<i>no</i>).'],
    ['accented word', '*élan* _niño_', '<i>élan</i> <i>niño</i>'],
    ['emoji inside', '*wow 😀*', '<i>wow 😀</i>'],
  ])('%s', (_label, input, want) => {
    expect(chatMarkup(input)).toBe(want);
  });
});

describe('left as typed', () => {
  it.each([
    ['plain text', 'no markers here', 'no markers here'],
    ['snake_case name', 'my_user_name voted', 'my_user_name voted'],
    ['maths', '2*3*4 = 24', '2*3*4 = 24'],
    ['space inside', '* not this *', '* not this *'],
    ['only one marker', 'I *think so', 'I *think so'],
    ['single tilde is not strike', 'the ~store~', 'the ~store~'],
    ['double marker alone', '**', '**'],
    ['underscores alone', '__ and ___', '__ and ___'],
    ['pair across lines', '*one\ntwo*', '*one<br>two*'],
    ['web address', 'see https://x.com/a_b_c_d and www.y.com/_x_', 'see https://x.com/a_b_c_d and www.y.com/_x_'],
    ['address next to formatting', '*look* https://x.com/_a_', '<i>look</i> https://x.com/_a_'],
    ['inside an HTML tag', '<a href="https://x.com/_a_">*link*</a>', '<a href="https://x.com/_a_"><i>link</i></a>'],
    ['tilde path', 'cd ~/Projects', 'cd ~/Projects'],
    ['emoticon', 'ok *_* right', 'ok *_* right'],
    ['other faces', '~_~ and *-* and _._', '~_~ and *-* and _._'],
    ['face next to formatting', 'ok *_* **really**', 'ok *_* <b>really</b>'],
    ['numbers next to markers still format', '**Day 3** and __Room 12__', '<b>Day 3</b> and <u>Room 12</u>'],
  ])('%s', (_label, input, want) => {
    expect(chatMarkup(input)).toBe(want);
  });
});

describe('stored result (chatMarkup, then safeHtml with links allowed)', () => {
  it.each([
    ['bold survives the cleaner', '**hi**', '<b>hi</b>', '<b>hi</b>'],
    ['no formatting across a tag; the cleaner strips the attribute', '*<b onmouseover="x">hi</b>*', '*<b onmouseover="x">hi</b>*', '*<b>hi</b>*'],
    ['line break survives the cleaner', 'one\ntwo', 'one<br>two', 'one<br>two'],
    ['typed HTML still works', '<i>old</i> and *new*', '<i>old</i> and <i>new</i>', '<i>old</i> and <i>new</i>'],
  ])('%s', (_label, input, marked, stored) => {
    expect(chatMarkup(input)).toBe(marked);
    expect(safeHtml(chatMarkup(input), ['a'])).toBe(stored);
  });
});

describe("PHP's Unicode rules (the u flag)", () => {
  it('a no-break space counts as a space, so it is no face and no pair', () => {
    expect(chatMarkup('a\u00a0*_*\u00a0b')).toBe('a\u00a0*_*\u00a0b');
    expect(chatMarkup('*\u00a0no\u00a0*')).toBe('*\u00a0no\u00a0*');
  });
  it('a web address right after a letter is not an address', () => {
    expect(chatMarkup('éhttps://x.com/_a_')).toBe('éhttps://x.com/<i>a</i>');
  });
  it('a web address ends at a no-break space', () => {
    expect(chatMarkup('https://x.com/a\u00a0_b_')).toBe('https://x.com/a\u00a0<i>b</i>');
  });
});
