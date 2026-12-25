// The vote scanner's parity check: the TypeScript scanner against the real
// Perl (bin/scan_posts_for_votes.pl) over every stored thread of a game with
// the vote counter. Run by remote.sh on the dev VM, on a throwaway copy of the
// rebuild database (prepare.sql: no one dead yet, and a Replacements view for
// the Perl); don't run it by hand. Prints counts and ids only, never names or
// post text.
//
//   tsx parity.ts plan <out>      writes <out>/segments.txt, the Perl runs to
//                                 make: "game after" per line
//   tsx parity.ts compare <out>   reads <out>/perl/<game>-<after>.{out,rc},
//                                 prints the summary, writes <out>/report.json
//
// The Perl died on an empty post, and the collector then stopped; the next
// scan started after that post. So each game is scanned in segments: from the
// start, then again after each post the TypeScript (Perl mode) says the Perl
// dies on. A Perl run that doesn't die where expected shows as a difference.
//
// Compared:
//   - parity: the Perl's lines against the scanner in Perl mode (PERL_SCAN),
//     given exactly what the Perl read (its own queries, short.txt).
//   - each fix or decision on its own, against Perl mode, listing the games and
//     articles it changes (Todd, 2026-12-24): `unicode` (accents), `comma`
//     (an unknown vote's text with a comma), `skipEmptyPosts`, the new
//     runner's input (votes_scan_people, votes_nicknames, votes_scan_posts),
//     `holderTimes` on it, and `seatTurns` on top of that (options A and B).
//   - the new scan as a whole (NEW_SCAN on the runner's input) against the
//     Perl: every article that differs must be one some fix above changes.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { callProc, closeDb, configureDb } from '../../src/db/callProc.ts';
import { scanInput } from '../../src/jobs/votes.ts';
import { handOff } from '../../src/votes/apply.ts';
import { utf8Bytes } from '../../src/votes/postText.ts';
import { NEW_SCAN, PERL_SCAN, perlLine, scanPosts, type ScanEvent, type ScanInput, type ScanOptions, type ScanSeat } from '../../src/votes/scanner.ts';

const [mode, out] = process.argv.slice(2);
if ((mode !== 'plan' && mode !== 'compare') || !out) {
  console.error('usage: tsx parity.ts plan|compare <out>');
  process.exit(2);
}
const SHORT_FILE = process.env.SHORT_FILE ?? '/app/bin/short.txt';
const PAGE = 1000;

const host = process.env.CASSY_DB_HOST ?? '127.0.0.1';
const conn = await mysql.createConnection({ host, port: 3306, user: 'root', password: '', database: 'werewolf', dateStrings: true, supportBigNumbers: true, charset: 'UTF8MB4_GENERAL_CI' });
const q = async <T>(sql: string, p: unknown[] = []): Promise<T[]> => (await conn.query(sql, p))[0] as T[];
// The new runner's procedures, as the jobs account (prepare.sql makes it).
configureDb({ host, port: 3306, database: 'werewolf', passwords: { jobs: 'throwaway' }, connectionLimit: 2 });

// What the Perl read, with its own queries.
const shortLines = readFileSync(SHORT_FILE, 'latin1').split('\n');
if (shortLines.at(-1) === '') shortLines.pop();
const perlNicknames = shortLines.map((l) => {
  const [abbrev = '', name = ''] = l.split(',');
  return { abbrev, name };
});

async function perlInput(gameId: number): Promise<ScanInput> {
  const [g] = await q<{ vote_by_alias: string; allow_nightfall: string; allow_nolynch: string }>('select vote_by_alias, allow_nightfall, allow_nolynch from Games where id= ? ;', [gameId]);
  const living = await q<{ name: string; id: number; player_alias: string | null }>(
    "select LCASE(u.name) AS name, u.id, p.player_alias from Players_r p, Users u where p.game_id = ? and ( (p.death_phase is null or p.death_phase ='') and (p.death_day is null or p.death_day ='') ) and p.user_id = u.id ",
    [gameId],
  );
  const moderators = await q<{ name: string; id: number }>('select LCASE(Users.name) AS name, Users.id from Moderators, Users where Moderators.game_id = ? and Moderators.user_id = Users.id;', [gameId]);
  const reps = await q<{ user_id: number; seat_name: string; replace_id: number; rep_name: string }>(
    'select r.user_id, LCASE(o.name) AS seat_name, r.replace_id, LCASE(u.name) AS rep_name, r.replaced_at from Replacements r join Users o on o.id = r.user_id join Users u on u.id = r.replace_id where r.game_id = ? order by r.user_id, r.id',
    [gameId],
  );
  const seats = new Map<number, ScanSeat>();
  for (const r of reps) {
    const seat = seats.get(r.user_id) ?? { holders: [{ userId: r.user_id, name: r.seat_name, startedAt: null }] };
    // replaced_at is empty for every row in these games (checked by the report).
    seat.holders.push({ userId: r.replace_id, name: r.rep_name, startedAt: null });
    seats.set(r.user_id, seat);
  }
  const posts = await q<{ article_id: number; user_id: number; time_stamp: string; text: string; num_edits: number }>(
    'select Posts.article_id, Posts.user_id, Posts.time_stamp, Posts.text, Posts.num_edits from Posts where Posts.game_id = ? and Posts.article_id > ? and ( (Posts.user_id in (select user_id from Players_all where Players_all.game_id = Posts.game_id)) OR (Posts.user_id in (select user_id from Moderators where Moderators.game_id = Posts.game_id)) OR Posts.user_id = 306) order by Posts.article_id;',
    [gameId, 0],
  );
  return {
    game: { voteByAlias: g?.vote_by_alias === 'Yes', allowNightfall: g?.allow_nightfall === 'Yes', allowNoKill: g?.allow_nolynch === 'Yes' },
    living: living.map((p) => ({ userId: p.id, name: p.name, alias: p.player_alias })),
    moderators: moderators.map((m) => ({ userId: m.id, name: m.name })),
    seats: [...seats.values()],
    nicknames: perlNicknames,
    posts: posts.map((p) => ({ articleId: p.article_id, userId: p.user_id, time: 0, text: p.text, numEdits: p.num_edits })),
  };
}

// What the new runner reads (src/jobs/votes.ts runVoteScan), from the start.
async function newInput(gameId: number): Promise<ScanInput> {
  const [game] = await callProc<Parameters<typeof scanInput>[0]>('jobs', 'votes_scan_game', [gameId]);
  if (!game) throw new Error(`game ${gameId}: no row`);
  const posts: Parameters<typeof scanInput>[3] = [];
  let after = 0;
  for (;;) {
    const page = await callProc<Parameters<typeof scanInput>[3][number]>('jobs', 'votes_scan_posts', [gameId, after, PAGE]);
    posts.push(...page);
    const last = page.at(-1);
    if (page.length < PAGE || last === undefined) break;
    after = last.article_id;
  }
  const people = await callProc<Parameters<typeof scanInput>[1][number]>('jobs', 'votes_scan_people', [gameId]);
  const nicknames = await callProc<{ nickname: string; name: string }>('jobs', 'votes_nicknames', []);
  return scanInput(game, people, nicknames, posts, true);
}

/** A scan the Perl way: restart after each post it died on. */
function segmented(input: ScanInput, options: ScanOptions): { events: ScanEvent[]; starts: number[] } {
  const events: ScanEvent[] = [];
  const starts = [0];
  let posts = input.posts;
  for (;;) {
    const r = scanPosts({ ...input, posts }, options);
    events.push(...r.events);
    if (r.stoppedAt === null) return { events, starts };
    const stop = r.stoppedAt;
    starts.push(stop);
    posts = posts.filter((p) => p.articleId > stop);
  }
}

// A line as the Perl printed it, as bytes: Perl mode already holds text as
// bytes; Unicode mode's text is encoded.
const perlModeLine = (e: ScanEvent): string => perlLine(e);
const unicodeLine = (e: ScanEvent): string => utf8Bytes(perlLine(e));

/** Articles whose lines differ between two scans. */
function diffArticles(a: readonly string[], b: readonly string[]): number[] {
  const group = (lines: readonly string[]) => {
    const m = new Map<number, string[]>();
    for (const l of lines) {
      const id = Number(l.slice(0, l.indexOf(',')));
      const list = m.get(id) ?? [];
      list.push(l);
      m.set(id, list);
    }
    return m;
  };
  const ga = group(a);
  const gb = group(b);
  const out: number[] = [];
  for (const id of new Set([...ga.keys(), ...gb.keys()])) {
    if ((ga.get(id) ?? []).join('\n') !== (gb.get(id) ?? []).join('\n')) out.push(id);
  }
  return out.sort((x, y) => x - y);
}

// PARITY_GAMES (ids, comma-separated) checks only those games, for a quick run.
const only = new Set((process.env.PARITY_GAMES ?? '').split(',').filter((s) => s !== '').map(Number));
const games = (await q<{ id: number }>("SELECT id FROM Games WHERE auto_vt <> 'No' ORDER BY id")).map((g) => g.id).filter((id) => only.size === 0 || only.has(id));

if (mode === 'plan') {
  const segments: string[] = [];
  for (const id of games) {
    const { starts } = segmented(await perlInput(id), PERL_SCAN);
    for (const s of starts) segments.push(`${id} ${s}`);
  }
  writeFileSync(`${out}/segments.txt`, segments.join('\n') + '\n');
  mkdirSync(`${out}/perl`, { recursive: true });
  console.log(`plan: ${games.length} games with the vote counter, ${segments.length} Perl runs (${segments.length - games.length} restarts after an empty post)`);
  await conn.end();
  await closeDb();
  process.exit(0);
}

// compare
type Changes = Record<string, number[]>; // game id -> article ids
const fixes = ['unicode', 'comma', 'skipEmptyPosts', 'runnerInput', 'holderTimes', 'seatTurns'] as const;
const changed: Record<(typeof fixes)[number], Changes> = { unicode: {}, comma: {}, skipEmptyPosts: {}, runnerInput: {}, holderTimes: {}, seatTurns: {} };
const parityDiffs: Changes = {};
const parityDied: number[] = [];
const newUnexplained: Changes = {};
const newExplained: Record<string, number> = {};
const c: Record<string, number> = {};
const inc = (k: string, n = 1) => (c[k] = (c[k] ?? 0) + n);
const segs = readFileSync(`${out}/segments.txt`, 'utf8').trim().split('\n').map((l) => l.split(' ').map(Number) as [number, number]);
const segsOf = new Map<number, number[]>();
for (const [g, a] of segs) segsOf.set(g, [...(segsOf.get(g) ?? []), a]);
const replacedAt = await q<{ n: number }>("SELECT COUNT(*) AS n FROM Rebuild21_replacements r JOIN Games g ON g.id = r.game_id WHERE g.auto_vt <> 'No' AND r.replaced_at IS NOT NULL");

for (const id of games) {
  inc('games');
  const pin = await perlInput(id);
  inc('posts read by the Perl queries', pin.posts.length);

  // The Perl's lines, segment by segment; read as bytes, as the TypeScript's Perl mode holds text.
  const perlLines: string[] = [];
  let died = false;
  const starts = segsOf.get(id) ?? [0];
  for (let i = 0; i < starts.length; i++) {
    const base = `${out}/perl/${id}-${starts[i]}`;
    const text = readFileSync(`${base}.out`, 'latin1');
    const rc = Number(readFileSync(`${base}.rc`, 'utf8').trim());
    const expectDie = i < starts.length - 1;
    if ((rc !== 0) !== expectDie) died = true;
    perlLines.push(...text.split('\n').filter((l) => l !== ''));
  }
  inc('Perl lines', perlLines.length);

  // Parity: Perl mode, the Perl's input.
  const perl = segmented(pin, PERL_SCAN);
  const perlTs = perl.events.map(perlModeLine);
  const d = diffArticles(perlLines, perlTs);
  if (died) parityDied.push(id);
  if (d.length > 0) parityDiffs[id] = d;
  else if (!died) inc('games the same');

  // Each fix alone.
  const record = (fix: (typeof fixes)[number], arts: number[]) => {
    if (arts.length > 0) changed[fix][id] = arts;
  };
  const baseBytes = perlTs;
  record('unicode', diffArticles(baseBytes, segmented(pin, { ...PERL_SCAN, unicode: true }).events.map(unicodeLine)));
  record('skipEmptyPosts', diffArticles(baseBytes, scanPosts(pin, { ...PERL_SCAN, skipEmptyPosts: true }).events.map(perlModeLine)));
  const handed = (fix: boolean) => handOff(perl.events, fix).map((e) => JSON.stringify([e.articleId, e.voter, e.votee, e.type, e.misc, e.valid === null ? null : String(e.valid), e.edited === null ? null : String(e.edited)]));
  const hOld = handed(false);
  const hNew = handed(true);
  record('comma', [...new Set(hOld.flatMap((h, i) => (h === hNew[i] ? [] : [perl.events[i]!.articleId])))].sort((x, y) => x - y));
  const nin = await newInput(id);
  if (nin.posts.length !== pin.posts.length) inc('games where the runner reads a different number of posts');
  const ninPerl = segmented(nin, PERL_SCAN).events.map(perlModeLine);
  record('runnerInput', diffArticles(baseBytes, ninPerl));
  const ninTimes = segmented(nin, { ...PERL_SCAN, holderTimes: true }).events.map(perlModeLine);
  record('holderTimes', diffArticles(ninPerl, ninTimes));
  record('seatTurns', diffArticles(ninTimes, segmented(nin, { ...PERL_SCAN, holderTimes: true, seatTurns: true }).events.map(perlModeLine)));

  // The new scan against the Perl.
  const full = scanPosts(nin, NEW_SCAN).events.map(unicodeLine);
  const fd = diffArticles(perlLines, full);
  const unexplained: number[] = [];
  for (const a of fd) {
    const by = fixes.filter((f) => f !== 'comma' && changed[f][id]?.includes(a));
    if (by.length === 0) unexplained.push(a);
    else newExplained[by.join('+')] = (newExplained[by.join('+')] ?? 0) + 1;
  }
  if (fd.length > 0) inc('games where the new scan differs from the Perl');
  inc('articles where the new scan differs from the Perl', fd.length);
  if (unexplained.length > 0) newUnexplained[id] = unexplained;
}

const count = (ch: Changes) => ({ games: Object.keys(ch).length, articles: Object.values(ch).reduce((n, a) => n + a.length, 0) });
console.log('== counts');
for (const [k, v] of Object.entries(c)) console.log(`${k}: ${v}`);
console.log(`replacement rows with a hand-over time: ${replacedAt[0]?.n ?? '?'}`);
console.log('== parity (Perl mode, the Perl input)');
console.log(`games that differ: ${count(parityDiffs).games} (${count(parityDiffs).articles} articles): ${Object.keys(parityDiffs).join(' ') || 'none'}`);
console.log(`games where the Perl didn't die where expected: ${parityDied.length}: ${parityDied.join(' ') || 'none'}`);
console.log('== what each fix changes, alone');
for (const f of fixes) console.log(`${f}: ${count(changed[f]).games} games, ${count(changed[f]).articles} articles`);
console.log('== the new scan against the Perl');
for (const [k, v] of Object.entries(newExplained)) console.log(`explained by ${k}: ${v} articles`);
console.log(`unexplained: ${count(newUnexplained).games} games, ${count(newUnexplained).articles} articles: ${Object.keys(newUnexplained).join(' ') || 'none'}`);
writeFileSync(`${out}/report.json`, JSON.stringify({ counts: c, parityDiffs, parityDied, changed, newExplained, newUnexplained }, null, 1));
await conn.end();
await closeDb();
