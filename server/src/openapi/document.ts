// The API's OpenAPI 3.1 description (npm run openapi writes docs/api/openapi.json).
//
// Nothing here runs in the API: it reads the code and builds the document.
//   - The routes, their methods and access rules come from Fastify's own route
//     table: the app is built (never started) and an onRoute hook lists them.
//   - What each route reads and answers comes from its handler's source: the
//     shapes passed to body(), query(), answer() (and .safeParse(req.query or
//     req.body)), the ids read with idParam(), and the statuses it sends itself
//     (reply.code(n) … apiError('code')). Each shape is the real zod object
//     from cassy-shared/api, turned into JSON Schema by zod's z.toJSONSchema.
//   - The words come from TSDoc and comments: the endpoint lists at the top of
//     shared/src/api/*.ts (one line per route), the rules function the handler
//     calls (its TSDoc), a comment above the route, and the shapes' and their
//     fields' TSDoc.
//   - The refusals come from the procedures the rules function calls: each
//     one's "-- Errors:" header line, answered as refusals.ts says (with the
//     route's own config.refusals).
// A route the source scan can't read still appears (from the route table),
// with what could be found; `warnings` says what was missing.

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { stripTypeScriptTypes } from 'node:module';
import * as sharedApi from 'cassy-shared/api';
import { parser } from 'typescript-eslint';
import { z } from 'zod';
import { buildApp } from '../api/app.ts';
import { REFUSALS, refusalAnswer, type RefusalStatus } from '../api/refusals.ts';
import type { AuthLib } from '../api/session.ts';
import { AUTH_COOKIE } from '../auth/tokens.ts';

/** The repository's root folder. */
const ROOT = resolve(import.meta.dirname, '../../..');
/** The server package's src folder. */
const SRC = resolve(import.meta.dirname, '..');

/** A JSON value in the document. */
type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
/** A JSON object in the document. */
type JsonObject = { [key: string]: Json };

/** One route as Fastify registered it. */
export interface RouteEntry {
  /** GET, POST, PUT, DELETE or PATCH. */
  method: string;
  /** The full address, with Fastify's `:param` placeholders (`/api/games/:id`). */
  url: string;
  /** Who may call it: `public`, `login` or `maxLevel N`. */
  access: string;
  /** The route's own statuses for procedure refusals (config.refusals). */
  refusals: Partial<Record<string, RefusalStatus>>;
}

/** The OpenAPI document and what the source scan couldn't find. */
export interface OpenApiResult {
  /** The OpenAPI 3.1 document. */
  document: JsonObject;
  /** Routes or shapes the scan couldn't read, for the person running it. */
  warnings: string[];
}

// --- Fastify's route table -------------------------------------------------

/** A login library that is never called: the app is only built, not used. */
const NO_AUTH: AuthLib = {
  resolveSession: () => Promise.reject(new Error('openapi: not used')),
  attemptLogin: () => Promise.reject(new Error('openapi: not used')),
  logout: () => Promise.reject(new Error('openapi: not used')),
  deleteToken: () => Promise.reject(new Error('openapi: not used')),
};

/**
 * Every /api route Fastify registers, from its onRoute hook (HEAD routes, which
 * Fastify adds for each GET, are left out).
 *
 * @returns The routes, sorted by address and method.
 */
export async function apiRoutes(): Promise<RouteEntry[]> {
  const app = buildApp({ logLevel: 'silent', trustProxy: false, discordWidget: false }, { live: null, auth: NO_AUTH });
  const routes: RouteEntry[] = [];
  // The /api plugin loads at ready(), so a hook added now still sees its routes.
  app.addHook('onRoute', (route) => {
    if (!route.url.startsWith('/api/')) return;
    const c = route.config ?? {};
    const access = c.public ? 'public' : c.maxLevel ? `maxLevel ${c.maxLevel}` : 'login';
    for (const method of [route.method].flat()) {
      if (method === 'HEAD') continue;
      routes.push({ method, url: route.url, access, refusals: c.refusals ?? {} });
    }
  });
  await app.ready();
  await app.close();
  return routes.sort((a, b) => a.url.localeCompare(b.url) || a.method.localeCompare(b.method));
}

// --- Reading source --------------------------------------------------------

/** An ESTree node from typescript-eslint's parser, loosely typed. */
interface Node {
  type: string;
  range: [number, number];
  [key: string]: unknown;
}

/** A parsed source file. */
interface Source {
  path: string;
  text: string;
  ast: Node;
}

/** The parser, as this file uses it. */
const tsParser = parser as unknown as { parseForESLint(code: string, options: object): { ast: Node } };

const sources = new Map<string, Source>();

/** Reads and parses a .ts file once. */
function source(path: string): Source {
  let s = sources.get(path);
  if (!s) {
    const text = readFileSync(path, 'utf8');
    const { ast } = tsParser.parseForESLint(text, { range: true, loc: false, comment: true, sourceType: 'module', ecmaVersion: 'latest' });
    s = { path, text, ast };
    sources.set(path, s);
  }
  return s;
}

/** Whether a value is an ESTree node. */
function isNode(v: unknown): v is Node {
  return typeof v === 'object' && v !== null && typeof (v as { type?: unknown }).type === 'string' && Array.isArray((v as { range?: unknown }).range);
}

/** Calls `visit` on `node` and every node under it; `visit` returning false skips a node's children. */
function walk(node: Node, visit: (n: Node) => boolean | void): void {
  if (visit(node) === false) return;
  for (const [key, value] of Object.entries(node)) {
    if (key === 'parent' || key === 'range' || key === 'loc') continue;
    if (Array.isArray(value)) {
      for (const v of value) if (isNode(v)) walk(v, visit);
    } else if (isNode(value)) {
      walk(value, visit);
    }
  }
}

/** The source text of a node. */
function textOf(s: Source, n: Node): string {
  return s.text.slice(n.range[0], n.range[1]);
}

/** A string literal's value, or null. */
function literal(n: unknown): string | null {
  return isNode(n) && n.type === 'Literal' && typeof n.value === 'string' ? n.value : null;
}

/** A plain identifier's name, or null. */
function identifier(n: unknown): string | null {
  return isNode(n) && n.type === 'Identifier' && typeof n.name === 'string' ? n.name : null;
}

/**
 * The comment lines just above a position (// lines or one /** block), as plain
 * text: comment marks and TSDoc tags removed.
 */
function commentAbove(s: Source, pos: number): string {
  const before = s.text.slice(0, pos);
  const lines = before.split('\n');
  lines.pop(); // the statement's own line, up to the node
  const taken: string[] = [];
  let inBlock = false;
  while (lines.length > 0) {
    const line = (lines[lines.length - 1] ?? '').trim();
    if (!inBlock && line.endsWith('*/')) {
      inBlock = true;
    }
    if (inBlock) {
      taken.unshift(line);
      lines.pop();
      if (line.startsWith('/*')) inBlock = false;
      continue;
    }
    if (line.startsWith('//')) {
      taken.unshift(line);
      lines.pop();
      continue;
    }
    break;
  }
  return cleanComment(taken.join('\n'));
}

/**
 * Comment text as Markdown, without its marks, TSDoc tags or `{@link}` braces.
 * Wrapped lines join into paragraphs; a `- ` line, and an indented line that
 * doesn't continue one (an endpoint list, a table of events), is a list item.
 */
function cleanComment(raw: string): string {
  const lines = raw
    .split('\n')
    .map((l) => l.trim().replace(/^\/\*\*?|\*\/$/g, '').replace(/^\/\/ ?|^\* ?|^\*$/, '').trimEnd());
  const out: string[] = [];
  let text: string[] = []; // the paragraph or list item being read
  let item = false; // the text is a list item
  let bulletIndent = -1; // a `- ` item's indent, while deeper lines continue it
  const flush = () => {
    if (text.length > 0) {
      if (!item && out.length > 0 && out[out.length - 1] !== '') out.push(''); // a paragraph after a list
      out.push((item ? '- ' : '') + text.join(' '));
    }
    text = [];
  };
  for (const l of lines) {
    if (/^\s*@/.test(l)) break; // the tags end the description
    const indent = l.length - l.trimStart().length;
    const words = l.trim();
    if (words === '') {
      flush();
      item = false;
      bulletIndent = -1;
      if (out.length > 0 && out[out.length - 1] !== '') out.push('');
    } else if (/^[-*] /.test(words)) {
      flush();
      item = true;
      bulletIndent = indent;
      text.push(words.slice(2));
    } else if (bulletIndent >= 0 && indent > bulletIndent) {
      text.push(words);
    } else if (indent >= 2) {
      flush();
      item = true;
      bulletIndent = -1;
      text.push(words);
    } else {
      if (item) flush();
      item = false;
      bulletIndent = -1;
      text.push(words);
    }
  }
  flush();
  return out
    .join('\n')
    .replace(/\{@link\s+([^}]+)\}/g, '$1')
    .replace(/ {2,}/g, ' ')
    .trim();
}

/**
 * Every `description` and `summary` text in the document with `<` written as
 * `&lt;`: Swagger UI reads them as Markdown, where `<code>` would start HTML.
 */
function escapeAngles(value: Json): Json {
  if (Array.isArray(value)) return value.map(escapeAngles);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, (k === 'description' || k === 'summary') && typeof v === 'string' ? v.replaceAll('<', '&lt;') : escapeAngles(v)]),
  );
}

/** The first sentence of a text. */
function firstSentence(text: string): string {
  const m = /^(.+?[.!?])(\s|$)/.exec(text.replace(/\n+/g, ' '));
  return (m?.[1] ?? text).trim();
}

// --- The endpoint lists in shared/src/api/*.ts -----------------------------

/** The one-line descriptions in the endpoint lists atop shared/src/api/*.ts and the route files, by "METHOD /api/path". */
function endpointLines(): Map<string, string> {
  const out = new Map<string, string>();
  const dir = join(ROOT, 'shared/src/api');
  const files = [...readdirSync(dir).filter((n) => n.endsWith('.ts')).map((n) => join(dir, n)), ...routeFiles()];
  for (const f of files) {
    let last: string | null = null;
    for (const line of readFileSync(f, 'utf8').split('\n')) {
      const m = /^\/\/\s+(GET|POST|PUT|DELETE|PATCH)\s+(\/api\/\S+)(.*)$/.exec(line);
      if (!m) {
        // A continuation: a deeper-indented comment line right after an entry.
        const more = /^\/\/\s{6,}(\S.*)$/.exec(line);
        if (last && more && out.has(last)) out.set(last, `${out.get(last)} ${more[1]}`);
        else last = null;
        continue;
      }
      const key = `${m[1]} ${(m[2] ?? '').replace(/\?.*$/, '')}`;
      const words = (m[3] ?? '').trim().replace(/\s{2,}/g, ' ');
      last = null;
      if (words && !out.has(key)) {
        out.set(key, words);
        last = key;
      }
    }
  }
  return out;
}

/** TSDoc of each exported shape in shared/src/api, and of its object fields. */
function shapeDocs(): Map<string, { doc: string; fields: Map<string, string> }> {
  const out = new Map<string, { doc: string; fields: Map<string, string> }>();
  const dir = join(ROOT, 'shared/src/api');
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.ts'))) {
    const s = source(join(dir, f));
    for (const st of (s.ast.body as Node[]) ?? []) {
      if (st.type !== 'ExportNamedDeclaration' || !isNode(st.declaration) || st.declaration.type !== 'VariableDeclaration') continue;
      for (const d of st.declaration.declarations as Node[]) {
        const name = identifier(d.id);
        if (!name) continue;
        const fields = new Map<string, string>();
        if (isNode(d.init)) {
          walk(d.init, (n) => {
            if (n.type === 'Property' && isNode(n.key)) {
              const key = identifier(n.key) ?? literal(n.key);
              const doc = commentAbove(s, n.range[0]);
              if (key && doc && !fields.has(key)) fields.set(key, doc);
            }
          });
        }
        out.set(name, { doc: commentAbove(s, st.range[0]), fields });
      }
    }
  }
  return out;
}

// --- Rules functions and their procedures ----------------------------------

/** What a rules function says and which procedures it calls. */
interface RulesInfo {
  doc: string;
  procedures: Set<string>;
  /** Refusal codes the TypeScript throws itself (`new ProcRefusal(procedure, 'code')`). */
  codes: Set<string>;
  /** It can throw PermissionDenied (403 forbidden). */
  forbidden: boolean;
  /** The handler answers with its result (the call is inside answer()). */
  answered?: boolean;
}

/** A module's top-level functions (exported or not), by name, with the statement that holds each. */
function moduleFunctions(s: Source): Map<string, { fn: Node; holder: Node }> {
  const out = new Map<string, { fn: Node; holder: Node }>();
  for (const holder of (s.ast.body as Node[]) ?? []) {
    const st = holder.type === 'ExportNamedDeclaration' && isNode(holder.declaration) ? holder.declaration : holder;
    if (st.type === 'FunctionDeclaration') {
      const name = identifier(st.id);
      if (name) out.set(name, { fn: st, holder });
    } else if (st.type === 'VariableDeclaration') {
      for (const d of st.declarations as Node[]) {
        const name = identifier(d.id);
        if (name && isNode(d.init) && /Function/.test(d.init.type)) out.set(name, { fn: d.init, holder });
      }
    }
  }
  return out;
}

/** The relative imports of a module: each local name's module path and the name it has there. */
function relativeImports(s: Source): Map<string, { path: string; name: string }> {
  const out = new Map<string, { path: string; name: string }>();
  for (const st of (s.ast.body as Node[]) ?? []) {
    if (st.type !== 'ImportDeclaration' || st.importKind === 'type') continue;
    const spec = literal(st.source);
    if (!spec?.startsWith('.')) continue;
    for (const sp of (st.specifiers as Node[]) ?? []) {
      const local = identifier(sp.local);
      if (sp.type !== 'ImportSpecifier' || sp.importKind === 'type' || !local) continue;
      out.set(local, { path: resolve(dirname(s.path), spec), name: identifier(sp.imported) ?? literal(sp.imported) ?? local });
    }
  }
  return out;
}

/** Every routine name in sql/procedures (read once). */
let procedureNames: Set<string> | null = null;

/**
 * The TSDoc of a module function and the procedures it calls: through
 * callProc, through a helper given the procedure's name, or through the
 * functions it calls in its own module and in modules it imports.
 */
function rulesInfo(modulePath: string, name: string): RulesInfo | null {
  const s = source(modulePath);
  const found = moduleFunctions(s).get(name);
  if (!found) return null;
  procedureNames ??= new Set(procedurePaths().keys());
  const known = procedureNames;
  const procedures = new Set<string>();
  const codes = new Set<string>();
  let forbidden = false;
  const seen = new Set<string>([`${modulePath}#${name}`]);
  const follow = (f: Node, from: Source) => {
    const fns = moduleFunctions(from);
    const imports = relativeImports(from);
    walk(f, (n) => {
      // `if (!auth.user) throw …`: the login guard. The auth hook answers 401 first on
      // every route that needs a login, so it never answers by itself.
      if (n.type === 'IfStatement' && isNode(n.test) && textOf(from, n.test).replace(/\s/g, '') === '!auth.user') return false;
      if (n.type === 'NewExpression') {
        const made = identifier(n.callee);
        const code = literal((n.arguments as Node[])[1]);
        if (made === 'ProcRefusal' && code) codes.add(code);
        if (made === 'PermissionDenied') forbidden = true;
        return;
      }
      if (n.type !== 'CallExpression') return;
      const callee = identifier(n.callee);
      for (const arg of n.arguments as Node[]) {
        const text = literal(arg);
        if (text && known.has(text)) procedures.add(text);
      }
      if (!callee || callee === 'callProc') return;
      const target = fns.has(callee) ? { path: from.path, name: callee } : imports.get(callee);
      if (!target || seen.has(`${target.path}#${target.name}`)) return;
      seen.add(`${target.path}#${target.name}`);
      let next: Source;
      try {
        next = target.path === from.path ? from : source(target.path);
      } catch {
        return; // not a source file this scan reads
      }
      const fn = moduleFunctions(next).get(target.name);
      if (fn) follow(fn.fn, next);
    });
  };
  follow(found.fn, s);
  return { doc: commentAbove(s, found.holder.range[0]), procedures, codes, forbidden };
}

/** Each procedure file's path, by routine name. */
function procedurePaths(): Map<string, string> {
  const out = new Map<string, string>();
  const dir = join(ROOT, 'sql/procedures');
  for (const rel of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
    if (rel.endsWith('.sql')) out.set(rel.split(/[\\/]/).pop()!.replace(/\.sql$/, ''), join(dir, rel));
  }
  return out;
}

/** The refusal codes a procedure's "-- Errors:" header names (only codes refusals.ts knows). */
function procedureErrors(path: string): string[] {
  const header = readFileSync(path, 'utf8').split('\n');
  const codes = new Set<string>();
  let inErrors = false;
  for (const line of header) {
    if (!line.startsWith('--')) break;
    if (/^--\s*Errors:/i.test(line)) inErrors = true;
    else if (inErrors && !/^--\s{2,}/.test(line)) inErrors = false;
    if (!inErrors) continue;
    for (const m of line.matchAll(/\b[a-z][a-z0-9]*(?:_[a-z0-9]+)+\b|\b[a-z]{3,}\b/g)) {
      if (Object.hasOwn(REFUSALS, m[0])) codes.add(m[0]);
    }
  }
  return [...codes];
}

// --- Evaluating shapes -----------------------------------------------------

/** Turns TypeScript expression text into JavaScript. */
function toJs(text: string): string {
  const simple = text.replace(/\s+as\s+const\b/g, '');
  try {
    new Function(`return (${simple});`);
    return simple;
  } catch {
    return stripTypeScriptTypes(`(${text})`, { mode: 'strip' });
  }
}

/** Evaluates an expression with the given names in scope; undefined when it can't. */
function evaluate(text: string, scope: Record<string, unknown>): unknown {
  try {
    const names = Object.keys(scope).filter((n) => /^[A-Za-z_$][\w$]*$/.test(n));
    const fn = new Function(...names, `return (${toJs(text)});`) as (...args: unknown[]) => unknown;
    return fn(...names.map((n) => scope[n]));
  } catch {
    return undefined;
  }
}

/** The names a route file's imports bind, with their real values, and the modules they come from. */
async function importsOf(s: Source): Promise<{ scope: Record<string, unknown>; modules: Map<string, string> }> {
  const scope: Record<string, unknown> = {};
  const modules = new Map<string, string>();
  for (const st of (s.ast.body as Node[]) ?? []) {
    if (st.type !== 'ImportDeclaration' || st.importKind === 'type') continue;
    const spec = literal(st.source);
    if (!spec) continue;
    const local = spec.startsWith('.') ? resolve(dirname(s.path), spec) : null;
    let mod: Record<string, unknown>;
    try {
      mod = (await import(local ? pathToFileURL(local).href : spec)) as Record<string, unknown>;
    } catch {
      continue;
    }
    for (const sp of (st.specifiers as Node[]) ?? []) {
      if (sp.importKind === 'type') continue;
      const name = identifier(sp.local);
      if (!name) continue;
      if (sp.type === 'ImportNamespaceSpecifier') scope[name] = mod;
      else if (sp.type === 'ImportDefaultSpecifier') scope[name] = mod.default;
      else {
        const imported = identifier(sp.imported) ?? literal(sp.imported) ?? name;
        scope[name] = mod[imported];
        if (local) modules.set(name, local);
      }
    }
  }
  return { scope, modules };
}

/** The identifier a call chain starts from: `z` in z.object(…).optional(), `Order` in Order.extend(…). */
function rootName(n: unknown): string | null {
  if (!isNode(n)) return null;
  if (n.type === 'Identifier') return identifier(n);
  if (n.type === 'MemberExpression') return rootName(n.object);
  if (n.type === 'CallExpression') return rootName(n.callee);
  return null;
}

/**
 * Whether an initializer only builds values: literals, objects, arrays and calls on `z` or on
 * a zod shape already known. Nothing else is evaluated, so no code of the API runs here.
 */
function shapeLike(init: Node, scope: Record<string, unknown>): boolean {
  let ok = true;
  walk(init, (c) => {
    if (c.type === 'AwaitExpression' || c.type === 'NewExpression' || /Function/.test(c.type)) ok = false;
    if (c.type === 'CallExpression') {
      const root = rootName(c.callee);
      if (!root || !(root === 'z' || scope[root] instanceof z.ZodType)) ok = false;
    }
    return ok;
  });
  return ok;
}

/**
 * Adds to `scope` every const of the file that can be evaluated, in source order: top-level
 * ones and those of the functions that register routes, never inside a handler (an arrow or
 * function expression), so nothing a handler does runs here. Function values are skipped.
 */
function addConsts(s: Source, scope: Record<string, unknown>): void {
  walk(s.ast, (n) => {
    if (n.type === 'ArrowFunctionExpression' || n.type === 'FunctionExpression') return false;
    if (n.type !== 'VariableDeclarator') return;
    const name = identifier(n.id);
    if (!name || !isNode(n.init) || name in scope || /Function/.test(n.init.type) || !shapeLike(n.init, scope)) return;
    const value = evaluate(textOf(s, n.init), scope);
    if (value !== undefined) scope[name] = value;
  });
}

// --- One route's handler ---------------------------------------------------

/** What a handler's source says about its route. */
interface HandlerInfo {
  file: string;
  comment: string;
  bodies: z.ZodType[];
  queries: z.ZodType[];
  answers: z.ZodType[];
  idParams: Set<string>;
  /** Statuses the handler sends itself, with their codes (empty: no apiError seen). */
  own: Map<number, Set<string>>;
  badRequest: boolean;
  rules: RulesInfo[];
  unread: string[];
}

/** The route files to scan, and the function each one registers. */
function routeFiles(): string[] {
  const dir = join(SRC, 'api/routes');
  return [
    ...readdirSync(dir)
      .filter((n) => n.endsWith('.ts'))
      .map((n) => join(dir, n)),
    join(SRC, 'live/routes.ts'),
    join(SRC, 'api/app.ts'),
  ];
}

const HELPERS = new Set(['answer', 'body', 'query', 'idParam', 'apiError', 'safeHtml', 'requireUser']);

/** Scans every route file for `api.<method>(path, …, handler)` calls. */
async function scanHandlers(): Promise<Map<string, HandlerInfo>> {
  const out = new Map<string, HandlerInfo>();
  for (const path of routeFiles()) {
    const s = source(path);
    const { scope, modules } = await importsOf(s);
    addConsts(s, scope);
    const visit = (local: Record<string, unknown>, aliases: Map<string, string>) => (n: Node): boolean | void => {
      // for (const [path, run, shape] of [[…], […]] as const) api.get(path, …): one route per row.
      if (n.type === 'ForOfStatement' && isNode(n.left) && n.left.type === 'VariableDeclaration') {
        const pattern = (n.left.declarations as Node[])[0]?.id;
        let rows = n.right as Node;
        if (isNode(rows) && rows.type === 'TSAsExpression') rows = rows.expression as Node;
        if (isNode(pattern) && pattern.type === 'ArrayPattern' && isNode(rows) && rows.type === 'ArrayExpression') {
          for (const row of rows.elements as Node[]) {
            if (!isNode(row) || row.type !== 'ArrayExpression') continue;
            const rowScope = { ...local };
            const rowAliases = new Map(aliases);
            (pattern.elements as Node[]).forEach((el, i) => {
              const name = identifier(el);
              const item = (row.elements as Node[])[i];
              if (!name || !isNode(item)) return;
              if (shapeLike(item, local)) rowScope[name] = evaluate(textOf(s, item), local);
              const alias = identifier(item);
              if (alias) rowAliases.set(name, alias);
            });
            walk(n.body as Node, visit(rowScope, rowAliases));
          }
          return false;
        }
      }
      if (n.type !== 'CallExpression' || !isNode(n.callee) || n.callee.type !== 'MemberExpression') return;
      const method = identifier(n.callee.property);
      if (identifier(n.callee.object) !== 'api' || !method || !['get', 'post', 'put', 'delete', 'patch'].includes(method)) return;
      const args = n.arguments as Node[];
      const first = args[0];
      const url = literal(first) ?? (isNode(first) && shapeLike(first, local) ? evaluate(textOf(s, first), local) : undefined);
      const handler = args[args.length - 1];
      if (typeof url !== 'string' || !handler) return;
      out.set(`${method.toUpperCase()} /api${url}`, readHandler(s, n, handler, local, modules, aliases));
      return false;
    };
    walk(s.ast, visit(scope, new Map()));
  }
  return out;
}

/** Reads one route's handler: its shapes, ids, own statuses and rules functions. */
function readHandler(
  s: Source,
  call: Node,
  handler: Node,
  scope: Record<string, unknown>,
  modules: Map<string, string>,
  aliases: Map<string, string>,
): HandlerInfo {
  const info: HandlerInfo = {
    file: s.path,
    comment: commentAbove(s, call.range[0]),
    bodies: [],
    queries: [],
    answers: [],
    idParams: new Set(),
    own: new Map(),
    badRequest: false,
    rules: [],
    unread: [],
  };
  const locals = moduleFunctions(s);
  // Where the handler's answer() calls are, to tell the main rules call from helpers.
  const answerRanges: [number, number][] = [];
  walk(handler, (c) => {
    if (c.type === 'CallExpression' && identifier(c.callee) === 'answer') answerRanges.push(c.range);
  });
  const shape = (expr: Node | undefined, into: z.ZodType[]) => {
    if (!expr) return;
    const v = shapeLike(expr, scope) ? evaluate(textOf(s, expr), scope) : undefined;
    if (v instanceof z.ZodType) into.push(v);
    else info.unread.push(textOf(s, expr));
  };
  walk(handler, (c) => {
    if (c.type === 'NewExpression' && identifier(c.callee) === 'BadRequest') info.badRequest = true;
    if (c.type !== 'CallExpression') return;
    const cargs = c.arguments as Node[];
    const named = identifier(c.callee);
    const callee = named ? (aliases.get(named) ?? named) : null;
    if (callee === 'body') shape(cargs[1], info.bodies);
    else if (callee === 'query') shape(cargs[1], info.queries);
    else if (callee === 'answer') shape(cargs[0], info.answers);
    else if (callee === 'idParam') {
      const p = literal(cargs[1]);
      if (p) info.idParams.add(p);
    } else if (callee && !HELPERS.has(callee) && modules.has(callee)) {
      const r = rulesInfo(modules.get(callee)!, callee);
      if (r) info.rules.push({ ...r, answered: answerRanges.some(([a, b]) => c.range[0] >= a && c.range[1] <= b) });
    } else if (callee && locals.has(callee)) {
      // A helper of the route file that answers through a shape: function me(…): Me { return Me.parse(…) }
      const returns = locals.get(callee)!.fn.returnType;
      const ann = isNode(returns) && isNode(returns.typeAnnotation) ? returns.typeAnnotation : null;
      const typeName = ann && ann.type === 'TSTypeReference' ? identifier(ann.typeName) : null;
      const value = typeName ? scope[typeName] : undefined;
      if (value instanceof z.ZodType) info.answers.push(value);
    } else if (isNode(c.callee) && c.callee.type === 'MemberExpression') {
      const prop = identifier(c.callee.property);
      // shape.safeParse(req.query) / shape.parse(req.body)
      if ((prop === 'safeParse' || prop === 'parse') && isNode(cargs[0]) && cargs[0].type === 'MemberExpression') {
        const which = identifier(cargs[0].property);
        if (which === 'query') shape(c.callee.object as Node, info.queries);
        if (which === 'body') shape(c.callee.object as Node, info.bodies);
      }
      // reply.code(n).send(apiError('code', …)) or reply.code(n).send()
      if (prop === 'send' && isNode(c.callee.object) && c.callee.object.type === 'CallExpression') {
        const inner = c.callee.object;
        if (isNode(inner.callee) && inner.callee.type === 'MemberExpression' && identifier(inner.callee.property) === 'code') {
          const status = (inner.arguments as Node[])[0];
          const code = isNode(status) && typeof status.value === 'number' ? status.value : null;
          if (code !== null) {
            const codes = info.own.get(code) ?? new Set<string>();
            const sent = cargs[0];
            if (isNode(sent) && sent.type === 'CallExpression' && identifier(sent.callee) === 'apiError') {
              const e = literal((sent.arguments as Node[])[0]);
              if (e) codes.add(e);
            }
            info.own.set(code, codes);
          }
        }
      }
    }
  });
  return info;
}

// --- The document ----------------------------------------------------------

/** "/api/games/:id" as OpenAPI writes it: "/api/games/{id}". */
function openApiPath(url: string): string {
  return url.replace(/:([A-Za-z0-9_]+)/g, '{$1}');
}

/** A short, unique operation id from the method and address. */
function operationId(method: string, url: string): string {
  const words = url
    .replace(/^\/api\//, '')
    .split(/[/-]/)
    .filter(Boolean)
    .map((w) => (w.startsWith(':') ? `by ${w.slice(1)}` : w))
    .join(' ')
    .split(' ');
  return [method.toLowerCase(), ...words.map((w) => w.charAt(0).toUpperCase() + w.slice(1))].join('');
}

/** Removes the keys zod adds that OpenAPI components don't need. */
function tidy(schema: JsonObject): JsonObject {
  const { $schema: _s, $id: _i, ...rest } = schema;
  return rest;
}

/**
 * Builds the OpenAPI 3.1 document for every /api route.
 *
 * @returns The document, and warnings for routes or shapes the source scan couldn't read.
 */
export async function buildOpenApi(): Promise<OpenApiResult> {
  const warnings: string[] = [];
  const routes = await apiRoutes();
  const handlers = await scanHandlers();
  const lines = endpointLines();
  const docs = shapeDocs();
  const procs = procedurePaths();

  // Every exported shape of cassy-shared/api is a component, under its export name.
  const named = new Map<z.ZodType, string>();
  for (const [name, value] of Object.entries(sharedApi)) {
    if (value instanceof z.ZodType && !named.has(value)) named.set(value, name);
  }
  const outReg = z.registry<{ id: string }>();
  const inReg = z.registry<{ id: string }>();
  for (const [shape, name] of named) {
    outReg.add(shape, { id: name });
    inReg.add(shape, { id: `${name}Input` });
  }
  /** A reference to a shape: a component for a shared one, else a new component of its own. */
  const ref = (shape: z.ZodType, io: 'in' | 'out', fallback: string): JsonObject => {
    const reg = io === 'in' ? inReg : outReg;
    // A list or a nullable of a named shape needs no component of its own.
    if (shape instanceof z.ZodArray && named.has(shape.element as z.ZodType)) {
      return { type: 'array', items: ref(shape.element as z.ZodType, io, fallback) };
    }
    if (shape instanceof z.ZodNullable && named.has(shape.unwrap() as z.ZodType)) {
      return { anyOf: [ref(shape.unwrap() as z.ZodType, io, fallback), { type: 'null' }] };
    }
    let id = reg.get(shape)?.id;
    if (!id) {
      id = io === 'in' ? `${fallback}Input` : fallback;
      reg.add(shape, { id });
    }
    return { $ref: `#/components/schemas/${id}` };
  };

  const paths: Record<string, JsonObject> = {};
  const tags = new Map<string, string>();
  for (const route of routes) {
    const key = `${route.method} ${route.url}`;
    const h = handlers.get(key);
    const opId = operationId(route.method, route.url);
    if (!h) warnings.push(`${key}: no handler found in the route files`);
    for (const u of h?.unread ?? []) warnings.push(`${key}: couldn't read the shape ${u}`);

    const tag = h ? h.file.split('/').pop()!.replace(/\.ts$/, '').replace(/^app$/, 'health').replace(/^routes$/, 'live') : 'other';
    if (h && !tags.has(tag)) tags.set(tag, cleanComment(source(h.file).text.split('\n').filter((l, i, all) => all.slice(0, i + 1).every((x) => x.startsWith('//'))).join('\n')));

    // The main rules call: one whose result is answered, else the last that reaches a procedure.
    const rules = h?.rules.filter((r) => r.doc && r.procedures.size > 0) ?? [];
    const rulesDoc = (rules.find((r) => r.answered) ?? rules[rules.length - 1])?.doc ?? '';
    const line = lines.get(key);
    const listed = line ?? '';
    const summary = rulesDoc ? firstSentence(rulesDoc) : h?.comment ? firstSentence(h.comment) : listed || key;
    const description = [h?.comment !== summary ? h?.comment : '', rulesDoc !== summary ? rulesDoc : '', listed !== summary ? listed : '', `Access: ${route.access}.`]
      .filter(Boolean)
      .join('\n\n');

    // Parameters: the address's, then the query's fields.
    const parameters: Json[] = [];
    for (const m of route.url.matchAll(/:([A-Za-z0-9_]+)/g)) {
      const name = m[1] ?? '';
      const isId = h?.idParams.has(name) ?? false;
      parameters.push({
        name,
        in: 'path',
        required: true,
        schema: isId ? { type: 'integer', minimum: 1, maximum: 4294967295 } : { type: 'string' },
      });
    }
    for (const q of h?.queries ?? []) {
      const js = z.toJSONSchema(q, { io: 'input', unrepresentable: 'any' }) as JsonObject;
      const props = (js.properties ?? {}) as Record<string, JsonObject>;
      const required = new Set((js.required ?? []) as string[]);
      for (const [name, schema] of Object.entries(props)) {
        parameters.push({ name, in: 'query', required: required.has(name), schema });
      }
    }
    if (route.method !== 'GET') {
      parameters.push({
        name: 'X-Cassy-Request',
        in: 'header',
        required: true,
        description: "The API's CSRF check: every request that changes something sends it (403 forbidden without it).",
        schema: { type: 'string', const: '1' },
      });
    }

    // Answers: success, then each error status with its codes.
    const responses: Record<string, Json> = {};
    // A shape answered from several places (one per branch) is listed once.
    const answers = [...new Set(h?.answers ?? [])];
    const success = [...(h?.own.keys() ?? [])].filter((c) => c < 300);
    if (answers.length > 0) {
      const schemas = answers.map((a, i) => ref(a, 'out', `${opId}Answer${answers.length > 1 ? i + 1 : ''}`));
      responses['200'] = {
        description: 'The answer.',
        content: { 'application/json': { schema: schemas.length === 1 ? schemas[0]! : { oneOf: schemas } } },
      };
    } else if (!success.includes(204) || route.url === '/api/live') {
      responses['200'] =
        route.url === '/api/live'
          ? { description: 'A Server-Sent Events stream; each event carries its id, for Last-Event-ID.', content: { 'text/event-stream': { schema: { type: 'string' } } } }
          : { description: 'The answer (its shape is not declared with answer()).', content: { 'application/json': { schema: {} } } };
    }
    for (const c of success) if (c !== 200) responses[String(c)] = { description: c === 204 ? 'Done; no content.' : 'Success.' };

    const errors = new Map<number, Set<string>>();
    const add = (status: number, code: string) => {
      const set = errors.get(status) ?? new Set<string>();
      set.add(code);
      errors.set(status, set);
    };
    if ((h?.bodies.length ?? 0) > 0 || (h?.queries.length ?? 0) > 0 || (h?.idParams.size ?? 0) > 0 || h?.badRequest) add(400, 'bad_request');
    if (route.access !== 'public') {
      add(401, 'logged_out');
      add(401, 'blocked');
    }
    if (route.access.startsWith('maxLevel') || route.method !== 'GET') add(403, 'forbidden');
    for (const [status, codes] of h?.own ?? []) {
      if (status < 400) continue;
      if (codes.size === 0) add(status, 'error');
      for (const code of codes) add(status, code);
    }
    const procedures = new Set<string>();
    for (const r of h?.rules ?? []) {
      for (const p of r.procedures) procedures.add(p);
      if (r.forbidden) add(403, 'forbidden');
      for (const code of r.codes) {
        const a = refusalAnswer(code, route.refusals);
        if (a && a.status < 500) add(a.status, code);
      }
    }
    for (const p of procedures) {
      const path = procs.get(p);
      if (!path) continue;
      for (const code of procedureErrors(path)) {
        const a = refusalAnswer(code, route.refusals);
        if (a && a.status < 500) add(a.status, code);
      }
    }
    for (const status of [...errors.keys()].sort((a, b) => a - b)) {
      const codes = [...(errors.get(status) ?? [])].sort();
      const named = codes.filter((c) => c !== 'error');
      responses[String(status)] = {
        description: named.length > 0 ? `error: ${named.join(', ')}` : 'An error.',
        content: {
          'application/json': {
            schema:
              named.length > 0
                ? { allOf: [{ $ref: '#/components/schemas/ApiErrorBody' }, { type: 'object', properties: { error: { enum: named } } }] }
                : { $ref: '#/components/schemas/ApiErrorBody' },
          },
        },
      };
    }
    responses['500'] = { description: 'error: server_error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiErrorBody' } } } };

    const operation: JsonObject = {
      operationId: opId,
      summary,
      description,
      tags: [tag],
      'x-access': route.access,
      security: route.access === 'public' ? [] : [{ session: [] }],
      parameters,
      responses,
    };
    if (procedures.size > 0) operation['x-procedures'] = [...procedures].sort();
    const bodies = [...new Set(h?.bodies ?? [])];
    if (bodies.length > 0) {
      const schemas = bodies.map((b, i) => ref(b, 'in', `${opId}Body${bodies.length > 1 ? i + 1 : ''}`));
      operation.requestBody = { required: true, content: { 'application/json': { schema: schemas.length === 1 ? schemas[0]! : { oneOf: schemas } } } };
    }
    const p = openApiPath(route.url);
    paths[p] = { ...(paths[p] ?? {}), [route.method.toLowerCase()]: operation };
  }

  // Components: every shape the paths use (shared ones by name), with their TSDoc.
  const uri = (id: string) => `#/components/schemas/${id}`;
  const all: Record<string, JsonObject> = {};
  for (const reg of [outReg, inReg]) {
    const io = reg === inReg ? 'input' : 'output';
    const made = z.toJSONSchema(reg, { uri, io, unrepresentable: 'any' }) as { schemas: Record<string, JsonObject> };
    for (const [id, schema] of Object.entries(made.schemas)) all[id] = tidy(schema);
  }
  // Keep only what the paths reach.
  const keep = new Set<string>(['ApiErrorBody']);
  const queue: Json[] = [paths as unknown as Json];
  while (queue.length > 0) {
    const v = queue.pop();
    if (Array.isArray(v)) queue.push(...v);
    else if (v && typeof v === 'object') {
      const r = v.$ref;
      if (typeof r === 'string' && r.startsWith('#/components/schemas/')) {
        const id = r.slice('#/components/schemas/'.length);
        if (!keep.has(id) && all[id]) {
          keep.add(id);
          queue.push(all[id]!);
        }
      }
      queue.push(...Object.values(v));
    }
  }
  const schemas: Record<string, JsonObject> = {};
  for (const id of [...keep].sort()) {
    const schema = all[id];
    if (!schema) continue;
    const doc = docs.get(id.replace(/Input$/, ''));
    if (doc?.doc && !schema.description) schema.description = doc.doc;
    const props = schema.properties;
    if (doc && props && typeof props === 'object' && !Array.isArray(props)) {
      for (const [name, prop] of Object.entries(props)) {
        const d = doc.fields.get(name);
        if (d && prop && typeof prop === 'object' && !Array.isArray(prop) && !('description' in prop)) prop.description = d;
      }
    }
    schemas[id] = schema;
  }

  const pkg = JSON.parse(readFileSync(join(ROOT, 'server/package.json'), 'utf8')) as { version: string };
  const document: JsonObject = {
    openapi: '3.1.0',
    info: {
      title: 'Cassandra API',
      version: pkg.version,
      license: { name: 'GNU Affero General Public License v3.0', url: 'https://github.com/CassandraWerewolf/CassandraWeb/blob/main/LICENSE' },
      description:
        "The rebuilt Cassandra site's JSON API, shared by the web site and the mobile app. Every answer is JSON and never cached; " +
        'every error is {error, message}. Logged-in routes read the login cookie; every request that changes something sends ' +
        'X-Cassy-Request: 1. Generated by `npm run openapi` from the route table, the zod shapes (cassy-shared/api) and their TSDoc; ' +
        'x-access is the route\'s access rule and x-procedures the stored procedures behind it.',
    },
    servers: [{ url: '/' }],
    tags: [...tags].sort(([a], [b]) => a.localeCompare(b)).map(([name, description]) => ({ name, description })),
    paths: Object.fromEntries(Object.entries(paths).sort(([a], [b]) => a.localeCompare(b))) as Json,
    components: {
      securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: AUTH_COOKIE, description: 'The login cookie (POST /api/login sets it).' } },
      schemas: schemas as Json,
    },
  };
  return { document: escapeAngles(document) as JsonObject, warnings };
}
