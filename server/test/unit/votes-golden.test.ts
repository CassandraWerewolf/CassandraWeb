// The vote scanner against the real Perl: each golden file holds what the Perl
// (String::Trigram 0.12, XML::LibXML on libxml2 2.9.14, and
// bin/scan_posts_for_votes.pl and bin/insert_votes_db.pl unchanged) made of
// the invented cases next to it. They are frozen: the Perl and the script that
// ran it left the repo at go-live (git history has server/scripts/votes-golden/),
// so change a *.cases.json file only with its expected answer. Perl mode must
// match them exactly.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyEvents, handOff, type Write } from '../../src/votes/apply.ts';
import { postScanText, utf8Bytes } from '../../src/votes/postText.ts';
import { perlLine, scanPosts } from '../../src/votes/scanner.ts';
import { Trigram } from '../../src/votes/trigram.ts';
import { scanInput, type ScanCase } from './votes-cases.ts';

const dir = new URL('./votes-golden/', import.meta.url);
const read = <T>(name: string): T => JSON.parse(readFileSync(new URL(name, dir), 'utf8')) as T;
const asciiLower = (s: string): string => s.replace(/[A-Z]/g, (c) => c.toLowerCase());

describe('trigram matching (String::Trigram)', () => {
  const cases = read<{ id: string; base: string[]; inputs: string[] }[]>('trigram.cases.json');
  const expected = read<{ id: string; results: { input: string; best: string[]; similar: Record<string, string> }[] }[]>('trigram.expected.json');
  for (const c of cases) {
    const want = expected.find((e) => e.id === c.id);
    it(c.id, () => {
      const t = new Trigram(c.base.map(utf8Bytes), { lower: asciiLower });
      for (const r of want?.results ?? []) {
        const input = utf8Bytes(r.input);
        expect([...t.best(input)].sort(), `best for "${r.input}"`).toEqual(r.best.map(utf8Bytes).sort());
        const similar = Object.fromEntries([...t.similar(input)].map(([k, v]) => [k, v]));
        expect(similar, `similarities for "${r.input}"`).toEqual(
          Object.fromEntries(Object.entries(r.similar).map(([k, v]) => [utf8Bytes(k), Number(v)])),
        );
      }
      expect(want?.results.length).toBe(c.inputs.length);
    });
  }
});

/** XML::LibXML's toString() without its XML declaration and DOCTYPE lines. */
const body = (s: string): string => s.replace(/^<\?xml[^\n]*\n/, '').replace(/^<!DOCTYPE[^\n]*\n/, '');

describe('post text (quotes removed, written as libxml2 wrote it)', () => {
  const cases = read<{ id: string; html: string }[]>('html.cases.json');
  const expected = read<{ id: string; text: string | null; died: boolean }[]>('html.expected.json');
  for (const c of cases) {
    it(c.id, () => {
      const want = expected.find((e) => e.id === c.id);
      const got = postScanText(c.html, false);
      if (want?.died) expect(got).toBeNull();
      else expect(got).toBe(utf8Bytes(body(want?.text ?? '<missing>')));
    });
  }
});

/** A write as the stand-in DBI logged the Perl's statement and parameters (game id 1). */
function asPerlLog(w: Write): (string | null)[] {
  const s = (v: number | string | null): string | null => (v === null ? null : String(v));
  switch (w.kind) {
    case 'vote':
      return ['vote', '1', s(w.articleId), s(w.day), s(w.voter), s(w.votee ?? ''), w.type, w.misc, s(w.valid), s(w.edited)];
    case 'game_set':
      return ['game_set', w.phase, s(w.day), s(w.updatedTally), '1'];
    case 'day_log':
      return ['day_log', '1', w.phase, s(w.day), s(w.articleId), s(w.articleId)];
    case 'reset_moves':
      return ['reset_moves', '1'];
    case 'night_targets':
      return ['night_targets', s(w.votee ?? ''), '1'];
    case 'death':
      return ['death', w.deathPhase, s(w.deathDay), s(w.votee), '1'];
    case 'close': // new games only; the Perl had no such write
      return ['close', s(w.day), s(w.voter)];
  }
}

describe('scanning and saving (bin/scan_posts_for_votes.pl, bin/insert_votes_db.pl)', () => {
  const cases = read<ScanCase[]>('scan.cases.json');
  const expected = read<{ id: string; lines: string[]; died: boolean; writes: (string | null)[][] }[]>('scan.expected.json');
  // The Perl used hand-over times whenever it had them (the cases give some).
  const options = { unicode: false, holderTimes: true, skipEmptyPosts: false };
  for (const c of cases) {
    const want = expected.find((e) => e.id === c.id);
    it(`${c.id}: the scanner's lines`, () => {
      const { events, stoppedAt } = scanPosts(scanInput(c), options);
      expect(events.map(perlLine)).toEqual((want?.lines ?? ['<missing>']).map(utf8Bytes));
      expect(stoppedAt !== null).toBe(want?.died);
    });
    it(`${c.id}: what is saved`, () => {
      const { events, stoppedAt } = scanPosts(scanInput(c), options);
      const writes = stoppedAt === null ? applyEvents(c.start, handOff(events, false)).writes : [];
      expect(writes.map(asPerlLog)).toEqual(want?.writes ?? [['<missing>']]);
    });
  }
});
