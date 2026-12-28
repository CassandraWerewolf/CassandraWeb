// VoteViewer's engine (shared/src/votes/viewer.ts): which votes it keeps, the replay,
// the Longest Held Last Vote order, the alignment letters in links, and the BGG and
// Cassandra exports, as the old werewolf/voteviewer/voteviewer.js worked them out.
import type { GameVotes, VoteEntry } from 'cassy-shared/api';
import { buildViewer, decodeAlignments, encodeAlignments, exportText, NO_DAY_KILL, stateAt, tallyAt, type Alignment } from 'cassy-shared/votes';
import { describe, expect, it } from 'vitest';

let article = 1000;
/** A vote log entry: "A>B" a vote, "A-" an unvote, "A*" a nightfall, "A!" no day kill, "A>B?" refused by the vote counter. */
function entry(code: string): VoteEntry {
  const m = /^(\w+)(>(\w+)|-|\*|!)(\?)?$/.exec(code)!;
  const [, voter, how, votee, refused] = m;
  return {
    id: ++article,
    type: how === '-' ? 'unvote' : 'vote',
    valid: !refused,
    edited: false,
    voter: { id: null, name: voter! },
    votee: votee ? { id: null, name: votee } : null,
    misc: how === '*' ? 'nightfall' : how === '!' ? 'No Lynch' : null,
    postedAt: new Date(Date.UTC(2026, 11, 2, 0, article % 60)).toISOString(),
    articleId: article,
  };
}
const log = (...days: { votes: string[]; notVoting?: string[] }[]): GameVotes => ({
  days: days.map((d, i) => ({ day: i + 1, votes: d.votes.map(entry), notVoting: (d.notVoting ?? []).map((name) => ({ id: null, name })) })),
});
const unknown = (): Alignment => 0;

describe('reading the log', () => {
  it('keeps valid votes in order, numbers the votes, and meets players in log order', () => {
    const g = buildViewer(log({ votes: ['A>C', 'B>C', 'A-', 'A>B'], notVoting: ['D'] }));
    expect(g.players).toEqual(['A', 'C', 'B', 'D']);
    expect(g.days[0]!.votes.map((v) => [v.kind, v.voter, v.votee, v.voteNum, v.previous])).toEqual([
      ['vote', 'A', 'C', 1, null],
      ['vote', 'B', 'C', 2, null],
      ['unvote', 'A', null, 0, 0],
      ['vote', 'A', 'B', 3, 2],
    ]);
  });

  it('drops what the old tool dropped: refused by the counter, nightfall or unvote first, a vote after nightfall', () => {
    const g = buildViewer(log({ votes: ['A>B?', 'A*', 'B-', 'C>A', 'C*', 'C>B'] }));
    expect(g.days[0]!.votes.map((v) => `${v.voter}:${v.kind}`)).toEqual(['C:vote', 'C:nightfall']);
    expect(g.discarded.map((d) => d.reason)).toEqual([
      'Not valid',
      'Nightfall without a previous vote having been cast.',
      'Unvote without a previous vote having been cast.',
      'Attempted vote after nightfall.',
    ]);
    // A refused vote still names its players.
    expect(g.days[0]!.players).toEqual(['A', 'B', 'C']);
  });

  it('a vote for no day kill counts against a stand-in that is never a player', () => {
    const g = buildViewer(log({ votes: ['A!', 'B>A'] }));
    expect(g.days[0]!.noDayKill).toBe(true);
    expect(g.players).not.toContain(NO_DAY_KILL);
    const t = tallyAt(g, 0, 1, unknown, true);
    expect(t.tally.map((r) => r.name)).toEqual([NO_DAY_KILL, 'A']);
    expect(t.notVoting).toEqual([]);
  });

  it('days come first to last whatever order the log sends', () => {
    const l = log({ votes: ['A>B'] }, { votes: ['B>A'] });
    l.days.reverse();
    expect(buildViewer(l).days.map((d) => d.day)).toEqual([1, 2]);
  });
});

describe('the replay', () => {
  const g = buildViewer(log({ votes: ['A>C', 'B>C', 'C>A', 'A-', 'A>B', 'B*'], notVoting: ['D'] }));
  const day = g.days[0]!;

  it('a later vote or an unvote takes the voter back; a nightfall cements their vote', () => {
    expect(stateAt(day, -1).active).toEqual([false, false, false, false, false, false]);
    expect(stateAt(day, 3).active).toEqual([false, true, true, true, false, false]);
    const end = stateAt(day, 5);
    expect(end.active).toEqual([false, true, true, false, true, true]);
    expect(end.nightfalled).toEqual([false, true, false, false, false, false]);
  });

  it('the tally at the end: counts, struck votes, "*", the highlight on the vote a nightfall cements', () => {
    const t = tallyAt(g, 0, 5, unknown, true);
    expect(t.alive).toBe(4);
    expect(t.total).toBe(4);
    expect(t.tally.map((r) => [r.name, r.count])).toEqual([
      ['C', 1],
      ['A', 1],
      ['B', 1],
    ]);
    const c = t.tally[0]!;
    expect(c.marks.map((k) => [k.name, k.voteNum, k.active, k.nightfalled, k.highlight])).toEqual([
      ['A', 1, false, false, false],
      ['B', 2, true, true, true],
    ]);
    expect(t.notVoting.map((p) => p.name)).toEqual(['D']);
    expect(t.current!.kind).toBe('nightfall');
  });

  it('Longest Held Last Vote: a tie goes to whoever has held their last vote longest', () => {
    // C's last counting vote is number 2, A's is 3, B's is 4.
    const t = tallyAt(g, 0, 5, unknown, true);
    expect(t.tally.map((r) => r.name)).toEqual(['C', 'A', 'B']);
  });

  it('without previous votes: struck votes and players with none left are hidden', () => {
    const t = tallyAt(g, 0, 3, unknown, false);
    expect(t.tally.map((r) => [r.name, r.marks.map((k) => k.name)])).toEqual([
      ['C', ['B']],
      ['A', ['C']],
    ]);
  });

  it('the inverted tally lists each voter by name with every vote they cast', () => {
    const t = tallyAt(g, 0, 5, unknown, true);
    expect(t.inverted.map((r) => [r.name, r.count, r.marks.map((k) => `${k.name}${k.active ? '' : '-'}`)])).toEqual([
      ['A', 2, ['C-', 'B']],
      ['B', 1, ['C']],
      ['C', 1, ['A']],
    ]);
  });

  it('an unvote highlights the vote it took back', () => {
    const t = tallyAt(g, 0, 3, unknown, true);
    expect(t.inverted[0]!.marks[0]).toMatchObject({ name: 'C', active: false, highlight: true });
  });
});

describe('alignment letters in links', () => {
  it('reads back what it wrote, 2 bits a player while every tag is 0-3', () => {
    const tags: Alignment[] = [1, 2, 0, 3, 1];
    expect(encodeAlignments([1, 2, 0])).toBe('Y'); // 01 10 00
    expect(decodeAlignments(encodeAlignments(tags), tags.length)).toEqual(tags);
  });

  it('3 bits a player once a tag is 4 or 5', () => {
    const tags: Alignment[] = [4, 1, 0, 2, 5];
    expect(encodeAlignments(tags)).toHaveLength(3);
    expect(decodeAlignments(encodeAlignments(tags), tags.length)).toEqual(tags);
  });

  it('text that does not read leaves everyone Unknown', () => {
    expect(decodeAlignments('%%', 3)).toEqual([0, 0, 0]);
  });
});

describe('exports', () => {
  const g = buildViewer(log({ votes: ['Al>Bo', 'Cy>Bo'], notVoting: ['Di <3'] }));
  const tags: Record<string, Alignment> = { Al: 1, Bo: 2 };
  const align = (n: string) => tags[n] ?? 0;
  const t = tallyAt(g, 0, 1, align, true);

  it('BGG: quoted, bold names, colors when asked, a link to the current vote', () => {
    const text = exportText(t, 1, 'bgg', { tally: true, inverted: true, alignment: true }, align);
    expect(text.startsWith('[q="VoteViewer"][b]DAY 1 VOTE TALLY[/b]\n\nPlayer (4/4) - # - Voted by\n\n')).toBe(true);
    expect(text).toContain('[b][color=red]Bo[/color][/b] - 2 - [color=green]Al(1)[/color], [bgcolor=yellow]Cy(2)[/bgcolor]');
    expect(text).toContain('\n\n---------------------\n\n[b]DAY 1 INVERTED TALLY[/b]');
    expect(text).toContain(`Cy voted for [color=red]Bo[/color] at [article=${g.days[0]!.votes[1]!.articleId}]`);
    expect(text.endsWith('[/article][/q]')).toBe(true);
  });

  it('Cassandra: HTML the chat keeps, names escaped, colors only when asked', () => {
    const text = exportText(t, 1, 'cassandra', { tally: true, inverted: false, alignment: false }, align);
    expect(text.startsWith('<b>VoteViewer</b> wrote:<hr /><b>DAY 1 VOTE TALLY</b><br /><br />')).toBe(true);
    expect(text).toContain('Not voting: Bo, Di &lt;3');
    expect(text).not.toContain('<font');
    expect(text).not.toContain('INVERTED');
    expect(text).toContain("<a href='https://boardgamegeek.com/article/");
  });
});
