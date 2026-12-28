// Emoji reactions: what counts as one emoji. The database takes 1 to 32 bytes
// (Chat_reactions.emoji); the server checks first that it is a single emoji,
// so text can't be posted as a "reaction".

/** Starts with an emoji: a pictograph, a flag letter, or a keycap (#, * or a digit with U+20E3). */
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

/**
 * Checks that `text` is one emoji that may be a chat reaction.
 *
 * @param text - The reaction as sent.
 * @returns True for one grapheme (skin tones, ZWJ sequences and flags included) that is an emoji, of at most 32 UTF-8 bytes.
 */
export function isReactionEmoji(text: string): boolean {
  if (text === '' || utf8Length(text) > 32) return false;
  const graphemes = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)];
  return graphemes.length === 1 && EMOJI.test(text);
}
