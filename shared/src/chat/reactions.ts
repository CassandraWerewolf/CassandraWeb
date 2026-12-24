// Emoji reactions: what counts as one emoji. The database takes 1 to 32 bytes
// (Chat_reactions.emoji); the server checks first that it is a single emoji,
// so text can't be posted as a "reaction".

const EMOJI = /^(?:\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9]\uFE0F?\u20E3)/u;

/** Bytes in UTF-8, as the database counts them (OCTET_LENGTH). */
function utf8Length(text: string): number {
  let n = 0;
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    n += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
  }
  return n;
}

/** True for one emoji (one grapheme: skin tones, ZWJ sequences and flags included) of at most 32 bytes. */
export function isReactionEmoji(text: string): boolean {
  if (text === '' || utf8Length(text) > 32) return false;
  const graphemes = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)];
  return graphemes.length === 1 && EMOJI.test(text);
}
