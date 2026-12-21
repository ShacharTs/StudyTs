import type { PrismaClient } from '@prisma/client';

interface TableInfoRow {
  name: string;
  type: string;
  notnull: number | bigint;
  pk: number | bigint;
}

interface ForeignKeyRow {
  from: string;
  table: string;
  to: string;
}

// One short string per column; PRAGMA returns BigInt flags, so nothing raw is passed through.
function describeColumn(c: TableInfoRow): string {
  const flags = [Number(c.pk) > 0 ? 'PK' : '', Number(c.notnull) > 0 ? 'NOT NULL' : ''].filter(Boolean).join(' ');
  return `${c.name} ${c.type}${flags ? ` ${flags}` : ''}`;
}

// Mask quoted values and comments while preserving statement offsets.
const SQL_QUOTED_OR_COMMENT = /'(?:[^']|'')*'|"(?:[^"]|"")*"|`(?:[^`]|``)*`|\[[^\]]*\]|--[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)/g;

function sqlCode(sql: string): string {
  return sql.replace(SQL_QUOTED_OR_COMMENT, (part) => (part.startsWith('--') || part.startsWith('/*') ? ' ' : '~').repeat(part.length));
}

export function validateReadOnlySql(sql: string): void {
  const code = sqlCode(sql).trim().replace(/;$/, '').trimEnd();
  if (code.includes(';')) throw new Error('sql: send exactly one read-only statement');
  if (!/^(?:SELECT|WITH)\b|^PRAGMA\s+TABLE_INFO\s*\(\s*[\w~.]+\s*\)$/i.test(code)) {
    throw new Error('Only read-only SELECT, WITH, or PRAGMA table_info queries are permitted');
  }
  const mutation = /\b(?:INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|REPLACE|ATTACH|DETACH|VACUUM)\b/i.exec(code);
  if (mutation) throw new Error(`sql: read-only queries cannot use ${mutation[0].toUpperCase()}`);
  if (/[?]|(?:^|[^\w:])[:@$][A-Za-z_0-9]\w*/.test(code)) {
    throw new Error('sql: use non-parameterized SQL. Write literal values directly.');
  }
}

const DEFAULT_ROW_LIMIT = 200;

function hasOuterLimit(code: string): boolean {
  let depth = 0;
  for (const [token] of code.matchAll(/[()]|\bLIMIT\b/gi)) {
    if (token === '(') depth++;
    else if (token === ')') depth--;
    else if (depth === 0) return true;
  }
  return false;
}

/** Keeps a careless SELECT from returning the whole database into the model's context. */
export function withDefaultLimit(sql: string): string {
  const trimmed = sql.trim();
  const code = sqlCode(trimmed).trimEnd();
  const end = code.endsWith(';') ? code.length - 1 : code.length;
  const bare = trimmed.slice(0, end).trimEnd();
  if (!/^\s*(SELECT|WITH)\b/i.test(code) || hasOuterLimit(code)) return bare;
  return `${bare} LIMIT ${DEFAULT_ROW_LIMIT}`;
}

/** The first table a query reads, used to list its real columns when a column name was guessed wrong. */
export function tableNameOf(sql: string): string | null {
  return /\bFROM\s+["`]?(\w+)["`]?/i.exec(sql)?.[1] ?? null;
}

async function columnHint(prisma: PrismaClient, sql: string, detail: string): Promise<string> {
  const table = tableNameOf(sql);
  if (!table || !/no such column/i.test(detail)) return '';
  try {
    const columns = await prisma.$queryRawUnsafe<TableInfoRow[]>(`PRAGMA table_info("${table}")`);
    return ` Columns of ${table}: ${columns.map((c) => c.name).join(', ')}.`;
  } catch {
    return '';
  }
}

// A one-line description of a long JSON text, or null when it is not JSON (then the caller truncates it as text).
function jsonSummary(val: string): string | null {
  const looksJson = (val.startsWith('{') && val.endsWith('}')) || (val.startsWith('[') && val.endsWith(']'));
  if (!looksJson) return null;
  try {
    const parsed = JSON.parse(val) as Record<string, unknown> | unknown[];
    const isArr = Array.isArray(parsed);
    const count = isArr ? parsed.length : Object.keys(parsed).length;
    return `${val.slice(0, 80)}... [JSON ${isArr ? 'array' : 'object'}: ${count} entries, ${val.length} chars]`;
  } catch {
    return null;
  }
}

/** Formats long strings or huge JSON payloads smartly for readability and token efficiency. */
export function formatSmartValue(val: unknown, maxLen = 160): unknown {
  if (typeof val !== 'string' || val.length <= maxLen) return val;
  const summary = jsonSummary(val);
  if (summary) return summary;
  return `${val.slice(0, maxLen - 20)}... [${val.length} chars]`;
}

/** Sorts object keys deterministically and applies smart value formatting. */
export function formatSmartRow(row: Record<string, unknown>, rawStrings = false): Record<string, unknown> {
  const sortedKeys = Object.keys(row).sort();
  const out: Record<string, unknown> = {};
  for (const k of sortedKeys) {
    out[k] = rawStrings ? row[k] : formatSmartValue(row[k]);
  }
  return out;
}

// A title is {en, he} or, from a catalog that has one language, a plain string.
const LIST_TOPICS_SQL = `SELECT c.id AS course, w.week_key AS week, t.section AS section, t.topic_id AS topic_id,
  COALESCE(json_extract(t.title, '$.en'), json_extract(t.title, '$')) AS title,
  CASE WHEN t.scene IS NOT NULL OR t.model IS NOT NULL THEN 1 ELSE 0 END AS has_scene,
  CASE WHEN json_type(t.model, '$.steps') = 'array' THEN 'steps'
       WHEN json_type(t.model, '$.motions') = 'array' THEN 'clips' END AS lesson_type
  FROM topics t JOIN weeks w ON w.id = t.week_id JOIN courses c ON c.id = w.course_id`;

// Column names once, then one array per topic: repeating {course, week, section, ...} on every row is most of the tokens.
const TOPIC_COLUMNS = ['course', 'week', 'section', 'topic_id', 'title', 'has_scene', 'lesson_type'] as const;
const MAX_TOPIC_ROWS = 200;

export function compactTopics(rows: Record<string, unknown>[]) {
  const shown = rows.slice(0, MAX_TOPIC_ROWS);
  return {
    columns: TOPIC_COLUMNS,
    rows: shown.map((row) => TOPIC_COLUMNS.map((column) => row[column])),
    count: rows.length,
    ...(rows.length > shown.length ? { truncated: `first ${MAX_TOPIC_ROWS} shown; pass course_id to narrow` } : {}),
  };
}

export function createSqliteTools(prisma: PrismaClient) {
  return {
    async listTopics(args: Record<string, unknown>): Promise<unknown> {
      const courseId = typeof args.course_id === 'string' && args.course_id ? args.course_id : null;
      const where = courseId ? ' WHERE c.id = ?' : '';
      const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(
        `${LIST_TOPICS_SQL}${where} ORDER BY c.id, w.week_key, t.section, t.topic_id`,
        ...(courseId ? [courseId] : [])
      );
      return compactTopics(Array.isArray(rows) ? rows : []);
    },

    async queryCourseDb(args: Record<string, unknown>): Promise<unknown> {
      const sql = String(args.sql || '').trim();
      const rawStrings = Boolean(args.rawStrings);
      validateReadOnlySql(sql);
      try {
        const rows = await prisma.$queryRawUnsafe<Record<string, unknown>[]>(withDefaultLimit(sql));
        const formatted = Array.isArray(rows)
          ? rows.map((r) => (r && typeof r === 'object' ? formatSmartRow(r, rawStrings) : r))
          : [];
        return { rows: formatted, count: formatted.length };
      } catch (err) {
        const detail = (err instanceof Error ? err.message.trim().split(/\r?\n/).pop() : String(err)) ?? '';
        const hint = await columnHint(prisma, sql, detail);
        throw new Error(
          `${detail}${hint} — call studyts_read with what=tables for the exact table and column names (SQL columns are snake_case, and not every table has every id: join through foreign keys, e.g. topics -> weeks via week_id -> courses via course_id).`,
          { cause: err },
        );
      }
    },

    async describeDbSchema(): Promise<unknown> {
      const tables = await prisma.$queryRawUnsafe<Array<{ name: string }>>(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_prisma_%'"
      );
      const tableNames = (Array.isArray(tables) ? tables.map((t) => t.name) : []).sort();
      const schema: Record<string, string[]> = {};
      const relations: string[] = [];
      for (const t of tableNames) {
        const keys = await prisma.$queryRawUnsafe<ForeignKeyRow[]>(`PRAGMA foreign_key_list("${t}")`);
        for (const k of Array.isArray(keys) ? keys : []) relations.push(`${t}.${k.from} -> ${k.table}.${k.to}`);
        const columns = await prisma.$queryRawUnsafe<TableInfoRow[]>(`PRAGMA table_info("${t}")`);
        schema[t] = (Array.isArray(columns) ? columns : []).map(describeColumn);
      }
      relations.sort();
      return { tables: tableNames, schema, relations };
    },
  };
}
