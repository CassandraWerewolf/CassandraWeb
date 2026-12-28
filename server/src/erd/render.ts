// Draws a laid-out area diagram (src/erd/layout.ts) as SVG: each table a
// box with a colored title bar and its columns (key marks, name, type; the
// COMMENTs as tooltips), other areas' tables as small gray boxes, and the
// foreign-key lines with a half-circle hop wherever two lines of different
// trunks cross, an arrowhead at each key they point at, and a dot where
// lines of one trunk join. Also draws the overview (src/erd/overview.ts):
// area boxes holding their tables' names, each linking to its diagram.

import { SIZE, type Box, type Diagram, type Hop, type Run, type Traced } from './layout.ts';
import { OVERVIEW, type Overview, pointsAtText } from './overview.ts';

const FONT = 'Helvetica, Arial, sans-serif';
const LINE = '#555555';

/** Text made safe inside SVG text and attributes. */
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A number as SVG writes it: at most one decimal. */
const n = (v: number) => String(Math.round(v * 10) / 10);

/** A table of this area: title bar, then one row per column. */
function tableBox(b: Box, color: string): string {
  const t = b.table!;
  const w = b.widths!;
  const fkCols = new Set(t.foreignKeys.flatMap((f) => f.columns));
  const out = [`<g class="table" id="${esc(`t-${t.name}`)}">`];
  out.push(`<rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.width)}" height="${n(b.height)}" fill="#ffffff" stroke="#333333"/>`);
  out.push(
    `<g><title>${esc(t.comment ?? t.name)}</title>` +
      `<rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.width)}" height="${SIZE.headHeight}" fill="${color}" stroke="#333333"/>` +
      `<text x="${n(b.x + b.width / 2)}" y="${n(b.y + SIZE.headHeight / 2 + 4)}" text-anchor="middle" font-weight="bold" font-size="${SIZE.headFont}">${esc(t.name)}</text></g>`,
  );
  const xName = b.x + w.marks;
  const xType = xName + w.name;
  t.columns.forEach((c, i) => {
    const y = b.y + SIZE.headHeight + i * SIZE.rowHeight;
    const base = y + SIZE.rowHeight / 2 + 4;
    const pk = t.primaryKey.includes(c.name);
    const marks = [pk ? 'PK' : '', fkCols.has(c.name) ? 'FK' : ''].filter(Boolean).join(' ');
    const tip = [c.fullType + (c.nullable ? ', may be NULL' : ''), c.comment].filter(Boolean).join(': ');
    out.push(
      `<g><title>${esc(`${c.name}: ${tip}`)}</title>` +
        `<rect x="${n(b.x)}" y="${n(y)}" width="${n(b.width)}" height="${SIZE.rowHeight}" fill="#ffffff" fill-opacity="0"/>` +
        (i > 0 ? `<line x1="${n(b.x)}" y1="${n(y)}" x2="${n(b.x + b.width)}" y2="${n(y)}" stroke="#dddddd"/>` : '') +
        (marks ? `<text x="${n(b.x + SIZE.pad)}" y="${n(base)}" font-size="9" fill="#666666">${marks}</text>` : '') +
        `<text x="${n(xName + SIZE.pad)}" y="${n(base)}" font-size="${SIZE.font}"${pk ? ' font-weight="bold"' : ''}>${esc(c.name)}</text>` +
        `<text x="${n(xType + SIZE.pad)}" y="${n(base)}" font-size="${SIZE.font}" fill="#555555">${esc(c.type)}${c.nullable ? '' : ' <tspan font-weight="bold">!</tspan>'}</text></g>`,
    );
  });
  const bottom = b.y + b.height;
  out.push(`<line x1="${n(xName)}" y1="${n(b.y + SIZE.headHeight)}" x2="${n(xName)}" y2="${n(bottom)}" stroke="#dddddd"/>`);
  out.push(`<line x1="${n(xType)}" y1="${n(b.y + SIZE.headHeight)}" x2="${n(xType)}" y2="${n(bottom)}" stroke="#dddddd"/>`);
  out.push('</g>');
  return out.join('');
}

/** Another area's table: a small gray box with its name. */
function stubBox(b: Box): string {
  return (
    `<g class="other"><title>${esc(`${b.name}: in another area`)}</title>` +
    `<rect x="${n(b.x)}" y="${n(b.y)}" width="${n(b.width)}" height="${n(b.height)}" rx="6" fill="#f2f2f2" stroke="#999999"/>` +
    `<text x="${n(b.x + b.width / 2)}" y="${n(b.y + b.height / 2 + 4)}" text-anchor="middle" font-size="${SIZE.font}" fill="#555555">${esc(b.name)}</text></g>`
  );
}

/** A run as SVG path commands; a horizontal run hops (a half circle over the top) at each of its crossings. */
function runPath(r: Run, hops: readonly Hop[]): string {
  if (!r.horizontal) return `M${n(r.at)} ${n(r.from)} L${n(r.at)} ${n(r.to)}`;
  const rad = SIZE.hop;
  const parts = [`M${n(r.from)} ${n(r.at)}`];
  for (const h of hops) {
    parts.push(`L${n(h.x - rad)} ${n(r.at)}`, `A${rad} ${rad} 0 0 1 ${n(h.x + rad)} ${n(r.at)}`);
  }
  parts.push(`L${n(r.to)} ${n(r.at)}`);
  return parts.join(' ');
}

/**
 * The SVG of one laid-out area diagram.
 * @param d - The diagram, from layoutArea.
 * @returns A standalone SVG document.
 */
export function renderDiagram(d: Diagram): string {
  const out = page(d.title, d.width, d.height);
  for (const b of d.boxes) out.push(b.table ? tableBox(b, d.color) : stubBox(b));
  out.push(...linesSvg(d), '</svg>');
  return `${out.join('\n')}\n`;
}

/** The start of a standalone SVG document: size, title, white page, the title text on top. */
function page(title: string, width: number, height: number): string[] {
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}">`,
    `<title>${esc(title)}</title>`,
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
    `<text x="${n(width / 2)}" y="22" text-anchor="middle" font-size="16">${esc(title)}</text>`,
  ];
}

/** One end of a line, as its tooltip names it: the table, and the column when there is one. */
const endName = (e: { table: string; column: string }) => (e.column ? `${e.table}.${e.column}` : e.table);

/** The lines: each trunk one path with its hops, an arrowhead at each end, a dot at each join. */
function linesSvg(d: Traced): string[] {
  const out = [`<g fill="none" stroke="${LINE}" stroke-width="1.2">`];
  const trunks = [...new Set(d.runs.map((r) => r.trunk))];
  for (const t of trunks) {
    const tip = d.lines
      .filter((l) => l.trunk === t)
      .map((l) => `${endName(l.from)} → ${endName(l.to)}`)
      .join('\n');
    const paths = d.runs.flatMap((r, i) => (r.trunk === t ? [runPath(r, d.hops.filter((h) => h.run === i))] : []));
    out.push(`<path d="${paths.join(' ')}"><title>${esc(tip)}</title></path>`);
  }
  out.push('</g>');
  const ends = new Map<string, { x: number; y: number }>();
  for (const l of d.lines) ends.set(l.targetPort, l.points.at(-1)!);
  out.push(`<g fill="${LINE}">`);
  for (const p of [...ends.values()].sort((a, b) => a.x - b.x || a.y - b.y)) {
    out.push(`<path d="M${n(p.x)} ${n(p.y)} l-7 -3.5 v7 z"/>`);
  }
  for (const j of d.joins) out.push(`<circle cx="${n(j.x)}" cy="${n(j.y)}" r="2.5"/>`);
  out.push('</g>');
  return out;
}

/**
 * The SVG of the laid-out overview.
 * @param o - The overview, from layoutOverview.
 * @returns A standalone SVG document.
 */
export function renderOverview(o: Overview): string {
  const out = page(o.title, o.width, o.height);
  for (const a of o.areas) {
    const href = `${a.area.id}.svg`;
    out.push(
      `<a href="${esc(href)}"><g class="area"><title>${esc(`${a.area.title}: ${a.area.about}`)}</title>` +
        `<rect x="${n(a.x)}" y="${n(a.y)}" width="${n(a.width)}" height="${n(a.height)}" rx="8" fill="#ffffff" stroke="#999999"/>` +
        `<text x="${n(a.x + 12)}" y="${n(a.y + 20)}" font-size="${SIZE.headFont}" font-weight="bold">${esc(a.area.title)}</text>` +
        (a.pointsAt.length
          ? `<text x="${n(a.x + 12)}" y="${n(a.y + a.height - 8)}" font-size="${OVERVIEW.font}" fill="#666666">${esc(pointsAtText(a.pointsAt))}</text>`
          : '') +
        '</g>',
    );
    for (const t of a.tables) {
      out.push(
        `<g class="table"><title>${esc(t.comment ?? t.name)}</title>` +
          `<rect x="${n(t.x)}" y="${n(t.y)}" width="${n(t.width)}" height="${n(t.height)}" rx="5" fill="${a.area.color}" stroke="#333333"/>` +
          `<text x="${n(t.x + t.width / 2)}" y="${n(t.y + t.height / 2 + 4)}" text-anchor="middle" font-size="${SIZE.font}">${esc(t.name)}</text></g>`,
      );
    }
    out.push('</a>');
  }
  out.push(...linesSvg(o), '</svg>');
  return `${out.join('\n')}\n`;
}
