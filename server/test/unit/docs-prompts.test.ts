// The developer docs, prompts and the Pages front page stay true to the repo:
// every file path they name exists, and each player prompt's example imports
// cleanly with the site's own import shape.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AmTemplateDocument, PhysicsDocument } from 'cassy-shared/api';
import { templateProblems } from 'cassy-shared/automod';

const ROOT = resolve(import.meta.dirname, '../../..');

/** The docs whose paths are checked, relative to the repo root. */
const DOCS = [
  'AGENTS.md',
  'CONTRIBUTING.md',
  'docs/README.md',
  'docs/index.html',
  ...['docs/dev', 'docs/prompts'].flatMap((dir) =>
    readdirSync(join(ROOT, dir))
      .filter((f) => f.endsWith('.md'))
      .map((f) => `${dir}/${f}`),
  ),
];

/** Top folders a path written in backticks may start with. */
const TOP = /^(server|web|mobile|shared|sql|docs|e2e|deploy|docker|bin|\.github)\//;

/**
 * The repo paths a Markdown or HTML file names: relative links (Markdown and
 * `href`), and backticked paths under a top folder (skipping patterns such
 * as `<group>`, `{a,b}` and `*`).
 */
function namedPaths(file: string): string[] {
  const text = readFileSync(join(ROOT, file), 'utf8');
  const out: string[] = [];
  const group = (m: RegExpMatchArray): string => m[1] ?? '';
  for (const target of [...text.matchAll(/\]\(([^)\s#]+)(?:#[^)]*)?\)/g), ...text.matchAll(/href="([^"#]+)"/g)].map(group)) {
    if (/^(https?:|mailto:)/.test(target) || target.startsWith('../../issues')) continue;
    out.push(join(dirname(file), target));
  }
  for (const code of [...text.matchAll(/`([^`\s]+)`/g)].map(group)) {
    if (TOP.test(code) && !/[<>{}*]/.test(code)) out.push(code.replace(/[.,:;)]+$/, ''));
  }
  return out;
}

/** The ```json blocks of a Markdown file, parsed. */
function jsonBlocks(file: string): unknown[] {
  const text = readFileSync(join(ROOT, file), 'utf8');
  return [...text.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => JSON.parse(m[1] ?? '') as unknown);
}

describe('docs and prompts', () => {
  it.each(DOCS)('every path %s names exists', (file) => {
    const missing = namedPaths(file).filter((p) => !existsSync(join(ROOT, p)));
    expect(missing).toEqual([]);
  });

  it('the automod prompt\'s example imports with no problems', () => {
    const [example] = jsonBlocks('docs/prompts/player-automod-template.md');
    const doc = AmTemplateDocument.parse(example);
    expect(templateProblems(doc)).toEqual([]);
  });

  it.each(['docs/prompts/player-physics-setup.md', 'docs/guides/physics.md'])('the physics example in %s imports, and its keys all resolve', (file) => {
    const blocks = jsonBlocks(file);
    expect(blocks).toHaveLength(1);
    const doc = PhysicsDocument.parse(blocks[0]);
    const keys = (list: { key: number }[]) => {
      const set = new Set(list.map((p) => p.key));
      expect(set.size).toBe(list.length);
      return set;
    };
    const rooms = keys(doc.rooms);
    const templates = keys(doc.templates);
    const locations = keys(doc.locations);
    keys(doc.exits);
    const room = (k: number | null) => k === null || rooms.has(k);
    for (const t of doc.templates) expect(room(t.room)).toBe(true);
    for (const l of doc.locations) expect(room(l.room)).toBe(true);
    for (const e of doc.exits) {
      expect(e.keyTemplate === null || templates.has(e.keyTemplate)).toBe(true);
      for (const link of e.links) expect(locations.has(link.from) && locations.has(link.to)).toBe(true);
    }
    for (const i of doc.items) {
      expect(i.template === null || templates.has(i.template)).toBe(true);
      expect(i.location === null || locations.has(i.location)).toBe(true);
      expect(room(i.room)).toBe(true);
    }
  });
});
