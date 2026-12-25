// VoteViewer's engine: replays a game's votes one at a time and works out the tally
// at any point of any day, with the Longest Held Last Vote order. A TypeScript port of
// werewolf/voteviewer/voteviewer.js (Todd Lewis, "Beowulf" on BGG, 2019-2023), which
// read the old JSON vote log; this one reads GET /api/games/:id/votes. The rules are
// the same; only the shapes changed (plain data and functions instead of classes, so
// each app draws the result in its own look). Shared by the web site and the mobile
// app; no page code in here. Players' alignment tags are their private guesses: they
// stay in the browser and in links, never on the server.

import type { GameVotes } from '../api/game.ts';

/** The alignments a player can be tagged with, by number (the number is what links carry). */
export const ALIGNMENTS = ['Unknown', 'Good', 'Evil', 'Third', 'Fourth', 'Fifth'] as const;
/** An alignment's number: an index into {@link ALIGNMENTS}. */
export type Alignment = 0 | 1 | 2 | 3 | 4 | 5;

/** The stand-in player a vote for no day kill counts against (never a real player, never "not voting"). */
export const NO_DAY_KILL = 'No Day Kill';
/** The vote log's words for a vote for no day kill (older games said "No Lynch" or "No Kill"). */
const NO_DAY_KILL_WORDS = new Set(['No Day Kill', 'No Kill', 'No Lynch']);

/** One vote VoteViewer kept: a vote for someone (or no day kill), a nightfall, or an unvote. */
export interface ViewerVote {
  /** Its place in the day's kept votes, from 0. */
  id: number;
  /** A vote for someone, a nightfall (cements the voter's last vote), or an unvote. */
  kind: 'vote' | 'nightfall' | 'unvote';
  /** Who cast it, as the log names them. */
  voter: string;
  /** Whom it's for (a vote only; {@link NO_DAY_KILL} for no day kill). */
  votee: string | null;
  /** A vote's number in the day's votes (1, 2, …); 0 for nightfalls and unvotes. */
  voteNum: number;
  /** The voter's previous kept vote that day (its id), or null. */
  previous: number | null;
  /** The BGG post that cast it. */
  articleId: number;
  /** When it was posted (UTC ISO). */
  postedAt: string;
}

/** One day of the replay. */
export interface ViewerDay {
  /** The game's day number. */
  day: number;
  /** The kept votes, in order. */
  votes: ViewerVote[];
  /** Everyone in the day (voters, votees, non-voters), in the order the log names them; no {@link NO_DAY_KILL}. */
  players: string[];
  /** Someone voted for no day kill that day (its stand-in then shows in the tally). */
  noDayKill: boolean;
}

/** A vote the replay left out, and why (the old tool logged these to the console). */
export interface DiscardedVote {
  /** The BGG post. */
  articleId: number;
  /** Why it was left out. */
  reason: string;
}

/** A game's votes, ready to replay. */
export interface ViewerGame {
  /** Everyone, in the order the log first names them (the order links store alignments in). */
  players: string[];
  /** The days, first to last. */
  days: ViewerDay[];
  /** The votes left out. */
  discarded: DiscardedVote[];
}

/**
 * Reads the vote log into days of kept votes, as the old parseVoteLog did: only votes the
 * vote counter called valid, and of those, a nightfall or unvote only after a vote of the
 * same day, and nothing after a nightfall.
 *
 * @param log - the game's vote log from GET /api/games/:id/votes
 * @returns the game, ready for {@link stateAt} and {@link tallyAt}
 */
export function buildViewer(log: GameVotes): ViewerGame {
  const players: string[] = [];
  const known = new Set<string>();
  const discarded: DiscardedVote[] = [];
  const meet = (name: string, day: string[], dayKnown: Set<string>) => {
    if (!known.has(name)) {
      known.add(name);
      players.push(name);
    }
    if (!dayKnown.has(name)) {
      dayKnown.add(name);
      day.push(name);
    }
  };

  const days = [...log.days]
    .sort((a, b) => a.day - b.day)
    .map((d): ViewerDay => {
      const dayPlayers: string[] = [];
      const dayKnown = new Set<string>();
      const votes: ViewerVote[] = [];
      const lastCast = new Map<string, number>();
      let noDayKill = false;
      let standard = 0;
      for (const v of d.votes) {
        meet(v.voter.name, dayPlayers, dayKnown);
        if (v.votee) meet(v.votee.name, dayPlayers, dayKnown);
        if (!v.valid) {
          discarded.push({ articleId: v.articleId, reason: v.edited ? 'Vote was edited' : (v.misc ?? 'Not valid') });
          continue;
        }
        let kind: ViewerVote['kind'];
        let votee: string | null = null;
        if (v.type === 'unvote') kind = 'unvote';
        else if (v.votee) {
          kind = 'vote';
          votee = v.votee.name;
        } else if (v.misc === 'nightfall') kind = 'nightfall';
        else if (v.misc !== null && NO_DAY_KILL_WORDS.has(v.misc)) {
          kind = 'vote';
          votee = NO_DAY_KILL;
          noDayKill = true;
        } else {
          discarded.push({ articleId: v.articleId, reason: `Unknown vote: ${v.misc ?? 'no target'}` });
          continue;
        }
        const previous = lastCast.get(v.voter.name) ?? null;
        const before = previous === null ? null : votes[previous]!;
        let refusal: string | null = null;
        if (kind === 'vote') {
          if (before?.kind === 'nightfall') refusal = 'Attempted vote after nightfall.';
        } else if (before?.kind !== 'vote') {
          refusal = kind === 'nightfall' ? 'Nightfall without a previous vote having been cast.' : 'Unvote without a previous vote having been cast.';
        }
        if (refusal) {
          discarded.push({ articleId: v.articleId, reason: refusal });
          continue;
        }
        const id = votes.length;
        votes.push({ id, kind, voter: v.voter.name, votee, voteNum: kind === 'vote' ? ++standard : 0, previous, articleId: v.articleId, postedAt: v.postedAt });
        lastCast.set(v.voter.name, id);
      }
      for (const n of d.notVoting) meet(n.name, dayPlayers, dayKnown);
      return { day: d.day, votes, players: dayPlayers, noDayKill };
    });
  return { players, days, discarded };
}

/** Which of a day's votes count at one point of the replay. */
export interface VoteState {
  /** Per vote id: it counts now (a later vote or an unvote by the same voter takes it back). */
  active: boolean[];
  /** Per vote id: its voter cemented it with a nightfall. */
  nightfalled: boolean[];
}

/**
 * The state after the day's votes up to and including `upTo` (-1: before the first), replayed
 * from the start as the old tool's "forward" button did.
 *
 * @param day - the day
 * @param upTo - the last vote replayed, -1 for none
 * @returns which votes count, and which are cemented
 */
export function stateAt(day: ViewerDay, upTo: number): VoteState {
  const active = day.votes.map(() => false);
  const nightfalled = day.votes.map(() => false);
  for (let i = 0; i <= upTo && i < day.votes.length; i++) {
    const v = day.votes[i]!;
    active[i] = true;
    if (v.previous === null) continue;
    active[v.previous] = false;
    if (v.kind === 'nightfall') {
      active[v.previous] = true;
      nightfalled[v.previous] = true;
    }
  }
  return { active, nightfalled };
}

/** One name in a tally line: a voter (tally) or a votee (inverted tally). */
export interface TallyMark {
  /** The other player's name. */
  name: string;
  /** Their alignment tag. */
  alignment: Alignment;
  /** The vote's number. */
  voteNum: number;
  /** It still counts (else it's shown struck through). */
  active: boolean;
  /** Cemented by a nightfall (shown with "*"). */
  nightfalled: boolean;
  /** It's the vote the replay is on (shown highlighted). */
  highlight: boolean;
}

/** One line of a tally: a player, their count, and the votes. */
export interface TallyRow {
  /** The player. */
  name: string;
  /** Their alignment tag. */
  alignment: Alignment;
  /** Votes that count against them (tally), or votes they cast (inverted tally). */
  count: number;
  /** The votes, in order. */
  marks: TallyMark[];
}

/** A day's tallies at one point of the replay. */
export interface DayTally {
  /** Players in the day ("Player (9/12)"). */
  alive: number;
  /** Everyone in the game. */
  total: number;
  /** By votee, in Longest Held Last Vote order. */
  tally: TallyRow[];
  /** By voter, by name. */
  inverted: TallyRow[];
  /** Players without a vote that counts, by name. */
  notVoting: { name: string; alignment: Alignment }[];
  /** The vote the replay is on, or null before the first. */
  current: ViewerVote | null;
}

const byName = (a: string, b: string) => {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  return x < y ? -1 : x > y ? 1 : 0;
};

/**
 * The day's tallies after vote `upTo`, as the old tool drew them.
 *
 * @param game - the game
 * @param dayIndex - the day's place in `game.days`
 * @param upTo - the last vote replayed, -1 for none
 * @param alignmentOf - each player's alignment tag
 * @param showPrevious - list votes taken back too (struck through); else only those that count
 * @returns the tally, the inverted tally and who isn't voting
 */
export function tallyAt(game: ViewerGame, dayIndex: number, upTo: number, alignmentOf: (name: string) => Alignment, showPrevious: boolean): DayTally {
  const day = game.days[dayIndex]!;
  const { active, nightfalled } = stateAt(day, upTo);
  const standard = day.votes.slice(0, upTo + 1).filter((v) => v.kind === 'vote');
  const current = upTo >= 0 ? (day.votes[upTo] ?? null) : null;
  const highlightId = current === null ? -1 : current.kind === 'vote' ? current.id : current.previous!;
  const align = (name: string): Alignment => (name === NO_DAY_KILL ? 0 : alignmentOf(name));
  const mark = (v: ViewerVote, name: string): TallyMark => ({
    name,
    alignment: align(name),
    voteNum: v.voteNum,
    active: active[v.id]!,
    nightfalled: nightfalled[v.id]!,
    highlight: v.id === highlightId,
  });

  // Longest Held Last Vote: most votes that count; then the lowest number among each one's
  // last counting vote; then whoever got the most recent vote of all (the old tool looked at
  // every vote received that day here, even ones past this point); then by name.
  const everyone = [...day.players, ...(day.noDayKill ? [NO_DAY_KILL] : [])];
  const received = (p: string) => standard.filter((v) => v.votee === p);
  const counting = (p: string) => received(p).filter((v) => active[v.id]).length;
  const lastHeld = (p: string) => received(p).reduce((n, v) => (active[v.id] ? v.voteNum : n), 0);
  const lastEver = (p: string) => day.votes.filter((v) => v.kind === 'vote' && v.votee === p).at(-1)?.articleId ?? 0;
  const ordered = [...everyone].sort((a, b) => counting(b) - counting(a) || lastHeld(a) - lastHeld(b) || lastEver(b) - lastEver(a) || byName(a, b));
  const tally = ordered
    .filter((p) => (showPrevious ? received(p).length > 0 : counting(p) > 0))
    .map((p) => ({
      name: p,
      alignment: align(p),
      count: counting(p),
      marks: received(p)
        .filter((v) => showPrevious || active[v.id])
        .map((v) => mark(v, v.voter)),
    }));

  const inverted = [...day.players]
    .sort(byName)
    .map((p) => ({ p, cast: standard.filter((v) => v.voter === p) }))
    .filter(({ cast }) => cast.length > 0)
    .map(({ p, cast }) => ({ name: p, alignment: align(p), count: cast.length, marks: cast.map((v) => mark(v, v.votee!)) }));

  const voting = new Set(standard.filter((v) => active[v.id]).map((v) => v.voter));
  const notVoting = day.players
    .filter((p) => !voting.has(p))
    .sort(byName)
    .map((name) => ({ name, alignment: align(name) }));

  return { alive: day.players.length, total: game.players.length, tally, inverted, notVoting, current };
}

/** The URL-safe alphabet of alignment strings in links (nothing in it changes when URL-encoded). */
const MAP = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/**
 * Packs the players' alignments for a link, as the old tool's b64ce did (so links read the
 * same): 2 bits a player while every tag is 0-3, else 3 bits, padded to 6-bit letters.
 *
 * @param alignments - each player's tag, in {@link ViewerGame.players} order
 * @returns the letters for the link's `a=`
 */
export function encodeAlignments(alignments: readonly Alignment[]): string {
  const bits = alignments.some((a) => a > 3) ? 3 : 2;
  let s = alignments.map((a) => a.toString(2).padStart(bits, '0')).join('');
  s += '0'.repeat(Math.ceil(s.length / 6) * 6 - s.length);
  let out = '';
  for (let i = 0; i < s.length; i += 6) out += MAP.charAt(parseInt(s.slice(i, i + 6), 2));
  return out;
}

/**
 * Unpacks a link's alignments, as the old tool's b64cd did; text that doesn't read leaves every player Unknown.
 *
 * @param text - the link's `a=`
 * @param count - how many players the game has
 * @returns each player's tag, in {@link ViewerGame.players} order
 */
export function decodeAlignments(text: string, count: number): Alignment[] {
  const bits = text.length * 3 - count < 3 ? 2 : 3;
  let s = '';
  for (const ch of text) {
    const n = MAP.indexOf(ch);
    if (n < 0) return Array<Alignment>(count).fill(0);
    s += n.toString(2).padStart(6, '0');
  }
  const out: Alignment[] = [];
  for (let i = 0; i < count; i++) {
    const n = parseInt(s.slice(i * bits, i * bits + bits) || '0', 2);
    out.push((n < ALIGNMENTS.length ? n : 0) as Alignment);
  }
  return out;
}

/** Where an export goes: a BGG post, or a Cassandra chat message. */
export type ExportTarget = 'bgg' | 'cassandra';

const MARKUP = {
  bgg: {
    bold: ['[b]', '[/b]'],
    highlight: ['[bgcolor=yellow]', '[/bgcolor]'],
    strike: ['[-]', '[/-]'],
    br: '\n',
    colors: ['', 'green', 'red', 'blue', 'orange', 'purple'],
    color: (c: string, t: string) => (c ? `[color=${c}]${t}[/color]` : t),
    link: (id: number, t: string) => `[article=${id}]${t}[/article]`,
  },
  cassandra: {
    bold: ['<b>', '</b>'],
    highlight: ['', ''],
    strike: ['<strike>', '</strike>'],
    br: '<br />',
    colors: ['', '#008000', '#ff0000', '#0000ff', '#ffa500', '#800080'],
    color: (c: string, t: string) => (c ? `<font color='${c}'>${t}</font>` : t),
    link: (id: number, t: string) => `<a href='https://boardgamegeek.com/article/${id}#${id}' target='_new'>${t}</a>`,
  },
} as const;

/** Text with its HTML characters escaped (names go into Cassandra exports as text). */
const htmlText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, '&#39;');

/**
 * When a vote was posted, as the old tool wrote it: "6:02 PM CST on 12/18/2026", in BGG time.
 *
 * @param iso - the time (UTC ISO)
 * @returns the time and date in US Central time
 */
export function voteTimeText(iso: string): string {
  const d = new Date(iso);
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/Chicago', hour12: true, timeZoneName: 'short' });
  return `${time} on ${d.toLocaleDateString('en-US', { timeZone: 'America/Chicago' })}`;
}

/**
 * A day's tallies as text to paste into a BGG post or a Cassandra chat message, as the old
 * tool's BGG and "Cassie" buttons copied them.
 *
 * @param t - the tallies, from {@link tallyAt} (with the "show previous votes" choice already applied)
 * @param day - the day number
 * @param target - where it goes
 * @param parts - which tallies, and whether to color names by alignment
 * @param alignmentOf - each player's alignment tag (for the current vote's line)
 * @returns the text to copy
 */
export function exportText(
  t: DayTally,
  day: number,
  target: ExportTarget,
  parts: { tally: boolean; inverted: boolean; alignment: boolean },
  alignmentOf: (name: string) => Alignment,
): string {
  const m = MARKUP[target];
  const text = (s: string) => (target === 'cassandra' ? htmlText(s) : s);
  const named = (name: string, a: Alignment) => (parts.alignment ? m.color(m.colors[a], text(name)) : text(name));
  const markText = (k: TallyMark) => {
    let s = text(k.name) + (k.nightfalled ? '*' : '') + `(${k.voteNum})`;
    if (!k.active) s = m.strike[0] + s + m.strike[1];
    if (parts.alignment) s = m.color(m.colors[k.alignment], s);
    if (k.highlight) s = m.highlight[0] + s + m.highlight[1];
    return s;
  };
  const lines = (rows: TallyRow[]) =>
    rows.map((r) => `${m.bold[0]}${named(r.name, r.alignment)}${m.bold[1]} - ${r.count} - ${r.marks.map(markText).join(', ')}${m.br}`).join('');
  const notVoting = `Not voting: ${t.notVoting.length ? t.notVoting.map((p) => named(p.name, p.alignment)).join(', ') : 'N/A'}`;
  const tallyText = `Player (${t.alive}/${t.total}) - # - Voted by${m.br}${m.br}${lines(t.tally)}${m.br}${notVoting}`;
  const invertedText = `Voter - # - Voted on${m.br}${m.br}${lines(t.inverted)}${m.br}${notVoting}`;

  const c = t.current;
  let currentText = '';
  if (c) {
    const align = (name: string) => (name === NO_DAY_KILL ? 0 : alignmentOf(name));
    const what = c.kind === 'vote' ? ` voted for ${named(c.votee!, align(c.votee!))}` : c.kind === 'nightfall' ? ' voted nightfall' : ' unvoted';
    currentText = `${named(c.voter, align(c.voter))}${what} at ${m.link(c.articleId, voteTimeText(c.postedAt))}`;
  }

  const heading = (what: string) => (target === 'bgg' ? `[b]DAY ${day} ${what}[/b]\n\n` : `<b>DAY ${day} ${what}</b><br /><br />`);
  const divider = target === 'bgg' ? '\n\n---------------------\n\n' : '<hr />';
  const body = [parts.tally ? heading('VOTE TALLY') + tallyText : '', parts.inverted ? heading('INVERTED TALLY') + invertedText : ''].filter(Boolean).join(divider);
  return target === 'bgg' ? `[q="VoteViewer"]${body}\n\n${currentText}[/q]` : `<b>VoteViewer</b> wrote:<hr />${body}<br /><br />${currentText}`;
}
