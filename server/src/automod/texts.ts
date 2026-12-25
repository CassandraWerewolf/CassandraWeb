// Automod's fixed texts (docs/rebuild/automod-plan.md, section 4): the rule
// set a new template starts from, the notice under every new game's rules,
// and filling a rule set's placeholders. BBCode, as BGG shows it.
//
// The starter is the old werewolf/automod/rulesets/template.txt (which no
// code used), in Cassandra's words: "day kill" for "lynch", <daykill> for
// <lynch>, spelling fixed. Owners' own rule sets are left as they wrote them.

/** The rule set a new template begins with: an example to change. */
export const STARTER_RULESET = `Basic 9-Player Ruleset

[b]Good Roles:[/b]

[u]Seer[/u] - Each night receives a vision of a target player as 'wolf' or 'not wolf.' The seer receives a vision on Night 0 of one randomly chosen player that is 'not wolf.' Thereafter, the seer chooses which player to view.

[u]Priest[/u] - Each night receives a vision of a target dead player. The vision tells the priest that dead player's exact role. The priest does not receive any vision on Night 0. Thereafter, the priest chooses one dead player to view.

[u]Hunter[/u] - If only two players remain in the game and the hunter is one of those players, then the good team wins even if the other player is a werewolf.

[u]3 Villagers[/u] - Ordinary villagers with no special powers.


[b]Evil Roles:[/b]

[u]2 Werewolves[/u] - The werewolves know each other's identity, and may private message/chat without restriction. Each night the wolves choose one target player to kill. There is no kill on Night 0.

[u]Sorcerer[/u] - Each night receives a vision of a target player as 'seer' or 'not seer.' The sorcerer receives a vision on Night 0 of one randomly chosen player that is 'not seer.' Thereafter, the sorcerer chooses which player to view. The sorcerer wins if the wolves win, but does not count as a werewolf for parity purposes (see below).


[b]Victory Conditions:[/b]

[u]Good[/u] - All good players win if all werewolves are eliminated, or if the last two players remaining are the hunter and one werewolf. The sorcerer does not have to be eliminated for Good to win.

[u]Evil[/u] - All evil players win if the wolves achieve parity: if at any time the number of wolves remaining equals the number of non-wolves remaining (including the sorcerer), evil wins. However, if one wolf is left with the hunter, then good wins. The sorcerer counts as a 'non-wolf' for these purposes.


[b]Day Kill Rules:[/b]

Each day players vote for one player to be killed. The player receiving the most votes is killed. If there is a tie between two or more players, the tied player with the <tiebreaker> is killed.

The day kill is at <daykill> BGG time. Votes cast with this time-stamp are counted. Votes cast after this time are invalid. Votes made during the night phase are invalid.

All votes must follow the Cassandra Vote Tally System rules (posted once the game starts). If all living players vote nightfall, dusk comes sooner.

Neither the player's role nor team is revealed when they are day killed.


[b]Night Orders:[/b]

Wolves, Seer, Sorcerer, and Priest must all submit their night orders by <night> BGG time. They do this with the Cassandra Game Order system in the Cassandra Chat System.

The wolves' night kill choice is revealed with the DAWN post. The players' role and team are not revealed.

If all living players (including those without night actions) click the 'Lock Game Actions' button, dawn comes sooner.


[b]Do not post the content of your Mod Chat room to the game thread. You may summarize, but direct copying is not allowed. Consider that like showing your card to the group in a face-to-face game.[/b]
`;

/**
 * The notice under every new automod game's rules (Decision H, 2026-12-25;
 * it replaces werewolf/automod/notice.txt, which said "Beta Testing" and
 * named former contacts). r{…}r and b{…}b are BGG's red and blue text.
 */
export const GAME_NOTICE = `
r{Please limit posts after you have been killed: no moderator is on duty to police them.}r

b{[b]Notice:[/b]
Cassandra is moderating this game by herself. Questions go to the Cassandra thread on BGG: https://boardgamegeek.com/thread/168792}b
`;

/** What a rule set's placeholders become in a game's first post. */
export interface RulesetValues {
  /** The day kill deadline ("17:01", or "24 hours after Dawn" in a Fast game). */
  daykill: string;
  /** The night deadline. */
  night: string;
  /** "longest held vote" or "longest held last vote". */
  tiebreaker: string;
}

/**
 * The rule set with its placeholders filled: <daykill> (or the old
 * <lynch>, which older rule sets use), <night> and <tiebreaker>, each
 * wherever it appears, in any case.
 *
 * @param text - the template's rule set (BBCode)
 * @param v - the game's words for each placeholder
 * @returns the rule set as the thread shows it
 */
export function fillRuleset(text: string, v: RulesetValues): string {
  return text
    .replace(/<(?:daykill|lynch)>/gi, () => v.daykill)
    .replace(/<night>/gi, () => v.night)
    .replace(/<tiebreaker>/gi, () => v.tiebreaker);
}

/**
 * The GeekMail to every player when a game starts (old automod.pl's "Auto-Mod Game Starting").
 *
 * @param title - the game's title
 * @param threadId - the game's BGG thread, or null (the mail links the site's front page)
 * @param site - the site's address, with no trailing slash
 * @returns the GeekMail's subject and body
 */
export function startMail(title: string, threadId: number | null, site: string): { subject: string; body: string } {
  const page = threadId === null ? site : `${site}/game/${threadId}`;
  return {
    subject: `${title} is starting`,
    body:
      `${title} is starting, moderated by Cassandra.\n\n` +
      'Your role is on the game page, and anything your role learns on Night 0 is in your chat with Cassandra.\n' +
      `${page}\n`,
  };
}

/**
 * A line of Cassandra's for a chat room: escaped, line breaks kept.
 *
 * @param text - plain text, with \n for a new line
 * @returns safe HTML (& < > " ' escaped, \n as <br>)
 */
export function noticeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
    .replace(/\n/g, '<br>');
}

/** A new game's settings, as its rules post states them. */
export interface GameSettingsText {
  /** The day kill's tie break. */
  tieBreak: 'lhv' | 'lhlv';
  /** Standard: the dusk and dawn clock times chosen ("16:00"); Fast: day and night lengths in minutes. */
  deadlines: { speed: 'Standard'; dusk: string; dawn: string } | { speed: 'Fast'; dayMinutes: number; nightMinutes: number };
  /** null: it starts when full; else when it may start. */
  start: Temporal.ZonedDateTime | null;
  /** Deadlines may fall on Saturday and Sunday. */
  weekends: boolean;
}

/**
 * A BGG clock time as the posts say it.
 *
 * @param clock - "16:00"
 * @returns "4:00 PM"
 */
export function clockText(clock: string): string {
  const [h, m] = clock.split(':').map(Number) as [number, number];
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * A length of time in words.
 *
 * @param minutes - the length, in minutes
 * @returns "1 hour 30 minutes", "45 minutes", "2 hours"
 */
export function lengthText(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const parts = [h > 0 ? `${h} ${h === 1 ? 'hour' : 'hours'}` : '', m > 0 ? `${m} ${m === 1 ? 'minute' : 'minutes'}` : ''];
  return parts.filter((p) => p !== '').join(' ');
}

/**
 * The tie break in words.
 *
 * @param tieBreak - lhv or lhlv
 * @returns "longest held vote" or "longest held last vote"
 */
export const tieBreakText = (tieBreak: 'lhv' | 'lhlv'): string => (tieBreak === 'lhv' ? 'longest held vote' : 'longest held last vote');

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * A new automod game's rules post (old new.php): the template's rule set
 * with its placeholders filled, the notice, the "Important Information"
 * block and when the game starts.
 *
 * @param ruleset - the template's rule set (BBCode)
 * @param g - the game's settings
 * @returns the post's BBCode
 */
export function rulesPost(ruleset: string, g: GameSettingsText): string {
  const d = g.deadlines;
  const tiebreaker = tieBreakText(g.tieBreak);
  const values: RulesetValues =
    d.speed === 'Standard'
      ? { daykill: clockText(d.dusk), night: clockText(d.dawn), tiebreaker }
      : { daykill: `${lengthText(d.dayMinutes)} after Dawn`, night: `${lengthText(d.nightMinutes)} after Dusk`, tiebreaker };
  const times =
    d.speed === 'Standard'
      ? `Dusk: ${values.daykill}\nDawn: ${values.night}\n`
      : `This is a Fast game.\nDay length: ${lengthText(d.dayMinutes)}\nNight length: ${lengthText(d.nightMinutes)}\n`;
  const weekend = g.weekends ? 'This game will run over the weekend.' : 'This game will not run over the weekend.';
  let starts = '[b]This game will start when full.[/b]';
  if (g.start !== null) {
    const s = g.start;
    const date = `${DAYS[s.dayOfWeek - 1]}. ${MONTHS[s.month - 1]} ${s.day}, ${s.year}`;
    const when = d.speed === 'Fast' ? `${date} at ${clockText(`${s.hour}:${String(s.minute).padStart(2, '0')}`)}` : date;
    starts = `[b]This game will not start until ${when}. If it isn't full by then, it will start as soon as it is full.[/b]`;
  }
  return (
    fillRuleset(ruleset, values) +
    GAME_NOTICE +
    `\nr{[b]Important Information:[/b]\nTiebreaker: ${tiebreaker}\n${times}Weekend Policy: ${weekend}\n}r\n` +
    `\n${starts}\n`
  );
}
