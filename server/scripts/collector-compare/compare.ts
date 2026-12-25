// The post collector's comparison with the old one, with no BGG traffic
// (Todd, 2026-12-24): every stored thread written out as BGG-style XML, read
// back by the new parser (src/jobs/thread.ts) and by the old one
// (get_thread.py's ElementTree and dateutil, old-parse.py), and, for a sample
// of games, collected into the database again by the new collector. Run by
// remote.sh on the dev VM against a throwaway copy of the rebuild database;
// don't run it by hand. Prints counts and ids only, never names or post text.
//
//   tsx compare.ts write <out>     writes <out>/xml/<game>.xml and <out>/stored/<game>.tsv
//   tsx compare.ts compare <out>   compares the new parser and old-parse.py's
//                                  <out>/py/<game>.tsv with what is stored, then
//                                  collects the sample games again
//
// The XML: one <article> per stored post, the poster's current name, the
// time as a Central postdate with its offset (as BGG sends them), the edits,
// the post as escaped text. Games with an even id have every non-ASCII
// character written as a character reference (&#233;), odd ones as UTF-8,
// so both ways BGG might send text are read. A post with a character XML
// can't carry (a control character) can't come from BGG either: left out
// and counted.

import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { closeDb, configureDb } from '../../src/db/callProc.ts';
import { collectRound } from '../../src/jobs/collector.ts';
import { parseThread } from '../../src/jobs/thread.ts';

const [mode, out] = process.argv.slice(2);
if ((mode !== 'write' && mode !== 'compare') || !out) {
  console.error('usage: tsx compare.ts write|compare <out>');
  process.exit(2);
}
const host = process.env.CASSY_DB_HOST ?? '127.0.0.1';
const conn = await mysql.createConnection({ host, port: 3306, user: 'root', password: '', database: 'werewolf', dateStrings: true, supportBigNumbers: true, charset: 'UTF8MB4_GENERAL_CI' });
const q = async <T>(sql: string, p: unknown[] = []): Promise<T[]> => (await conn.query(sql, p))[0] as T[];
const sha = (s: string): string => createHash('sha1').update(s, 'utf8').digest('hex');
const c: Record<string, number> = {};
const inc = (k: string, n = 1) => (c[k] = (c[k] ?? 0) + n);

interface Stored {
  article_id: number;
  name: string;
  t: string;
  text: string;
  num_edits: number;
}
const storedPosts = (game: number) =>
  q<Stored>(
    "SELECT p.article_id, u.name, DATE_FORMAT(p.time_stamp, '%Y-%m-%d %H:%i:%s') AS t, p.text, p.num_edits FROM Posts p JOIN Users u ON u.id = p.user_id WHERE p.game_id = ? ORDER BY p.article_id",
    [game],
  );
/** One line per post: id, then hashes of name and text, the time and the edits. */
const line = (id: number, name: string, t: string, edits: number, text: string | null) =>
  `${id}\t${sha(name)}\t${t}\t${edits}\t${text === null ? 'none' : sha(text)}`;

// eslint-disable-next-line no-control-regex
const NOT_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/;
const escapeText = (s: string, refs: boolean) => {
  const e = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return refs ? e.replace(/[^\u0000-\u007F]/gu, (ch) => `&#${ch.codePointAt(0)};`) : e;
};
const escapeAttr = (s: string, refs: boolean) => escapeText(s, refs).replace(/"/g, '&quot;').replace(/\n/g, '&#10;').replace(/\t/g, '&#9;');
const postdate = (t: string) => Temporal.PlainDateTime.from(t.replace(' ', 'T')).toZonedDateTime('America/Chicago').toString({ timeZoneName: 'never' });

const games = await q<{ id: number; thread_id: number | null; posts: number }>(
  'SELECT g.id, g.thread_id, COUNT(*) AS posts FROM Games g JOIN Posts p ON p.game_id = g.id GROUP BY g.id, g.thread_id ORDER BY g.id',
);

if (mode === 'write') {
  mkdirSync(`${out}/xml`, { recursive: true });
  mkdirSync(`${out}/stored`, { recursive: true });
  mkdirSync(`${out}/py`, { recursive: true });
  for (const g of games) {
    const refs = g.id % 2 === 0;
    const posts = await storedPosts(g.id);
    const kept = posts.filter((p) => !NOT_XML.test(p.text) && !NOT_XML.test(p.name));
    inc('posts left out: a character XML cannot carry', posts.length - kept.length);
    const articles = kept.map(
      (p) =>
        `<article id="${p.article_id}" username="${escapeAttr(p.name, refs)}" link="https://boardgamegeek.com/thread/${g.thread_id ?? 0}/article/${p.article_id}#${p.article_id}" postdate="${postdate(p.t)}" editdate="${postdate(p.t)}" numedits="${p.num_edits}"><subject>Re: x</subject><body>${escapeText(p.text, refs)}</body></article>`,
    );
    writeFileSync(
      `${out}/xml/${g.id}.xml`,
      `<?xml version="1.0" encoding="utf-8"?>\n<thread id="${g.thread_id ?? 0}" numarticles="${kept.length}" link="https://boardgamegeek.com/thread/${g.thread_id ?? 0}" termsofuse="https://boardgamegeek.com/xmlapi/termsofuse"><subject>x</subject><articles>\n${articles.join('\n')}\n</articles></thread>\n`,
    );
    writeFileSync(`${out}/stored/${g.id}.tsv`, kept.map((p) => line(p.article_id, p.name, p.t, p.num_edits, p.text)).join('\n') + '\n');
    inc('games written');
    inc('posts written', kept.length);
  }
  for (const [k, v] of Object.entries(c)) console.log(`${k}: ${v}`);
  await conn.end();
  process.exit(0);
}

// compare: the parsers.
const differ = (a: string[], b: string[]): number[] => {
  const m = new Map(a.map((l) => [l.slice(0, l.indexOf('\t')), l]));
  const ids = new Set<number>();
  for (const l of b) {
    const id = l.slice(0, l.indexOf('\t'));
    if (m.get(id) !== l) ids.add(Number(id));
    m.delete(id);
  }
  for (const id of m.keys()) ids.add(Number(id));
  return [...ids].sort((x, y) => x - y);
};
const fields = (what: string, a: string[], b: string[], ids: number[]) => {
  const ma = new Map(a.map((l) => [Number(l.slice(0, l.indexOf('\t'))), l.split('\t')]));
  const mb = new Map(b.map((l) => [Number(l.slice(0, l.indexOf('\t'))), l.split('\t')]));
  const names = ['id', 'name', 'time', 'edits', 'text'];
  for (const id of ids) {
    const x = ma.get(id);
    const y = mb.get(id);
    if (!x || !y) inc(`${what}: missing on one side`);
    else for (let i = 1; i < 5; i++) if (x[i] !== y[i]) inc(`${what}: ${names[i]} differs`);
  }
};
const readLines = (f: string) => readFileSync(f, 'utf8').split('\n').filter((l) => l !== '');
const newVsStored: Record<number, number[]> = {};
const oldVsStored: Record<number, number[]> = {};
const newVsOld: Record<number, number[]> = {};
const pyGames = new Set(readdirSync(`${out}/py`).map((f) => Number(f.replace('.tsv', ''))));
for (const g of games) {
  const stored = readLines(`${out}/stored/${g.id}.tsv`);
  const parsed = parseThread(readFileSync(`${out}/xml/${g.id}.xml`, 'utf8'));
  if (parsed === null) {
    inc('threads the new parser could not read');
    newVsStored[g.id] = [];
    continue;
  }
  inc('posts read by the new parser', parsed.articles.length);
  const mine = parsed.articles.map((a) => line(a.articleId, a.userName, a.timeStamp, a.numEdits, a.text));
  const d1 = differ(stored, mine);
  if (d1.length > 0) {
    newVsStored[g.id] = d1;
    fields('new parser vs stored', stored, mine, d1);
  }
  if (!pyGames.has(g.id)) {
    inc('threads the old parser could not read');
    continue;
  }
  const old = readLines(`${out}/py/${g.id}.tsv`);
  inc('posts read by the old parser', old.length);
  const d2 = differ(stored, old);
  if (d2.length > 0) {
    oldVsStored[g.id] = d2;
    fields('old parser vs stored', stored, old, d2);
  }
  const d3 = differ(old, mine);
  if (d3.length > 0) {
    newVsOld[g.id] = d3;
    fields('new parser vs old parser', old, mine, d3);
  }
}

// The sample: collected into the database again by the new collector.
const sample = new Set<number>();
const withThread = games.filter((g) => g.thread_id !== null && g.thread_id !== 0);
for (const g of [...withThread].sort((a, b) => b.posts - a.posts).slice(0, 10)) sample.add(g.id);
const nonAscii = await q<{ game_id: number }>(
  "SELECT game_id FROM Posts WHERE text <> CONVERT(text USING ascii) GROUP BY game_id ORDER BY COUNT(*) DESC LIMIT 10",
);
for (const g of nonAscii) if (withThread.some((w) => w.id === g.game_id)) sample.add(g.game_id);
const subs = await q<{ id: number }>("SELECT g.id FROM Games g WHERE g.status = 'Sub-Thread' AND g.thread_id <> 0 AND EXISTS (SELECT 1 FROM Posts p WHERE p.game_id = g.id) ORDER BY g.id LIMIT 5");
for (const g of subs) sample.add(g.id);
for (let i = 0; sample.size < 40 && i < withThread.length; i += Math.max(1, Math.floor(withThread.length / 15))) sample.add(withThread[i]!.id);

configureDb({ host, port: 3306, database: 'werewolf', passwords: { jobs: 'throwaway' }, connectionLimit: 2 });
const dbDiffs: Record<number, number[]> = {};
const log: string[] = [];
for (const id of [...sample].sort((a, b) => a - b)) {
  const before = (await storedPosts(id)).map((p) => line(p.article_id, p.name, p.t, p.num_edits, p.text));
  await conn.query('SET SESSION foreign_key_checks = 0');
  await conn.query('DELETE FROM Posts WHERE game_id = ?', [id]);
  await conn.query('SET SESSION foreign_key_checks = 1');
  const xml = readFileSync(`${out}/xml/${id}.xml`, 'utf8');
  const round = await collectRound(
    { fetchThread: async () => xml, scanVotes: async () => ({ updatedTally: null }), log: (l) => log.push(l) },
    id,
  );
  inc('sample games collected again');
  inc('sample posts inserted', round.games.reduce((n, g) => n + g.inserted, 0));
  inc('sample posts skipped (name has no account)', round.games.reduce((n, g) => n + g.unknown.length, 0));
  const after = (await storedPosts(id)).map((p) => line(p.article_id, p.name, p.t, p.num_edits, p.text));
  const kept = new Set(readLines(`${out}/stored/${id}.tsv`).map((l) => l.slice(0, l.indexOf('\t'))));
  const d = differ(before.filter((l) => kept.has(l.slice(0, l.indexOf('\t')))), after);
  if (d.length > 0) dbDiffs[id] = d;
  // Afterwards a running game has its collection time; a stopped one, after its last collection, none.
  const [g] = await q<{ running: number; at: string | null }>(
    "SELECT (g.status = 'In Progress' OR (g.status = 'Sub-Thread' AND p.status <=> 'In Progress')) AS running, g.posts_collected_at AS at FROM Games g LEFT JOIN Games p ON p.id = g.parent_game_id WHERE g.id = ?",
    [id],
  );
  inc(Number(g?.running) === 1 ? 'sample games running' : 'sample games stopped');
  if (Number(g?.running) === 1 && g?.at === null) inc('sample running games without a collection time (want 0)');
  if (Number(g?.running) !== 1 && g?.at !== null) inc('sample stopped games still waiting for a last collection (want 0)');
}

const count = (r: Record<number, number[]>) => `${Object.keys(r).length} games, ${Object.values(r).reduce((n, a) => n + a.length, 0)} posts`;
const ids = (r: Record<number, number[]>) => Object.entries(r).map(([g, a]) => `${g}:${a.slice(0, 20).join(',')}${a.length > 20 ? ',…' : ''}`).join(' ') || 'none';
console.log('== counts');
for (const [k, v] of Object.entries(c)) console.log(`${k}: ${v}`);
console.log(`games with posts: ${games.length}`);
console.log('== new parser vs stored');
console.log(`${count(newVsStored)}: ${ids(newVsStored)}`);
console.log('== old parser (get_thread.py) vs stored');
console.log(`${count(oldVsStored)}: ${ids(oldVsStored)}`);
console.log('== new parser vs old parser');
console.log(`${count(newVsOld)}: ${ids(newVsOld)}`);
console.log(`== the new collector, ${sample.size} sample games, saved and read back`);
console.log(`${count(dbDiffs)}: ${ids(dbDiffs)}`);
console.log(`log lines: ${log.length}; round lines: ${log.filter((l) => l.startsWith('[collect] round:')).length}`);
await conn.end();
await closeDb();
