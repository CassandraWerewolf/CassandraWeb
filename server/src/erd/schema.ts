// Reads the tables of sql/werewolf_schema.sql for the data model diagrams
// (src/erd/diagram.ts): each table's columns, primary key, foreign keys and
// COMMENTs. The file is a dump in one fixed layout (one column, key or
// constraint per line), so a line reader is enough; no SQL parser.

/** One column of a table. */
export interface Column {
  name: string;
  /** Its type as written, enum values shortened to `enum(…)`. */
  type: string;
  /** The full type, enum values included. */
  fullType: string;
  nullable: boolean;
  /** Its COMMENT, or null. */
  comment: string | null;
}

/** A foreign key: these columns point at those columns of another table. */
export interface ForeignKey {
  name: string;
  columns: string[];
  table: string;
  refColumns: string[];
}

/** One table of the schema. */
export interface Table {
  name: string;
  /** The table's COMMENT, or null. */
  comment: string | null;
  columns: Column[];
  /** The primary key's columns, in order. */
  primaryKey: string[];
  foreignKeys: ForeignKey[];
}

/** A quoted SQL string's text: '' becomes '. */
const unquote = (s: string) => s.replace(/''/g, "'");

/** The names in a list such as "`a`, `b`". */
const names = (list: string) => [...list.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);

/** A column's type at the start of `rest`, with any (...) part, quotes respected, and "unsigned". */
function readType(rest: string): string {
  const word = /^[a-z]+/i.exec(rest)?.[0] ?? '';
  let i = word.length;
  if (rest[i] === '(') {
    let quoted = false;
    for (i += 1; i < rest.length; i++) {
      const c = rest[i];
      if (c === "'") quoted = !quoted;
      else if (c === ')' && !quoted) break;
    }
    i += 1;
  }
  const type = rest.slice(0, i);
  return rest.slice(i).startsWith(' unsigned') ? `${type} unsigned` : type;
}

/** The text of a COMMENT '...' clause in `line`, or null. */
function commentOf(line: string): string | null {
  const m = /COMMENT[ =]'((?:[^']|'')*)'/.exec(line);
  return m ? unquote(m[1]!) : null;
}

/** Sets a column's nullability and description from its whole definition. */
function setColumn(c: Column, definition: string): void {
  c.nullable = !definition.split(" COMMENT '")[0]!.includes('NOT NULL');
  c.comment = commentOf(definition);
}

/**
 * Reads every CREATE TABLE of a schema dump.
 * @param sql - The text of sql/werewolf_schema.sql.
 * @returns The tables, in the file's order.
 * @throws Error when a CREATE TABLE has no end, or a foreign key's line doesn't read.
 */
export function parseSchema(sql: string): Table[] {
  const tables: Table[] = [];
  let table: Table | null = null;
  let column = ''; // the definition so far of the table's last column, while it may go on
  for (const line of sql.split('\n')) {
    const start = /^CREATE TABLE `([^`]+)` \($/.exec(line);
    if (start) {
      if (table) throw new Error(`Table ${table.name}: its CREATE TABLE has no end.`);
      table = { name: start[1]!, comment: null, columns: [], primaryKey: [], foreignKeys: [] };
      continue;
    }
    if (!table) continue;
    if (/^\)(?: ENGINE=\w+)?(?: COMMENT='(?:[^']|'')*')?;$/.test(line)) {
      table.comment = commentOf(line);
      tables.push(table);
      table = null;
      continue;
    }
    // A column's definition may go on over lines indented further (a long enum, a
    // generated column): its NOT NULL and COMMENT can be on those lines.
    const more = /^ {4,}(\S.*)$/.exec(line);
    if (more && table.columns.length > 0 && column !== '') {
      column += ` ${more[1]!}`;
      setColumn(table.columns[table.columns.length - 1]!, column);
      continue;
    }
    const col = /^ {2}`([^`]+)` (.*)$/.exec(line);
    if (col) {
      column = col[2]!;
      const fullType = readType(column);
      const added: Column = { name: col[1]!, fullType, type: fullType.startsWith('enum(') ? 'enum(…)' : fullType, nullable: true, comment: null };
      setColumn(added, column);
      table.columns.push(added);
      continue;
    }
    column = '';
    const pk = /^ {2}PRIMARY KEY \((.*)\)/.exec(line);
    if (pk) {
      table.primaryKey = names(pk[1]!);
      continue;
    }
    if (/^ {2}CONSTRAINT `[^`]+` FOREIGN KEY/.test(line)) {
      const fk = /^ {2}CONSTRAINT `([^`]+)` FOREIGN KEY \(([^)]*)\) REFERENCES `([^`]+)` \(([^)]*)\)/.exec(line);
      if (!fk) throw new Error(`A foreign key of ${table.name} doesn't read: ${line.trim()}`);
      table.foreignKeys.push({ name: fk[1]!, columns: names(fk[2]!), table: fk[3]!, refColumns: names(fk[4]!) });
    }
  }
  if (table) throw new Error(`Table ${table.name}: its CREATE TABLE has no end.`);
  return tables;
}
