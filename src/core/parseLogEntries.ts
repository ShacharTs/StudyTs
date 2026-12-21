// Turns the readable log text (src/core/shared/logFormat.ts) into entries for the Logs screen.
// A header line is `YYYY-MM-DD HH:MM:SS  LEVEL  [area] message`; indented lines under it are its fields and stack.
// Any other line (the digest's `run: <id>`, plain stderr text) becomes an entry without a level.

type LogLevel = 'info' | 'debug' | 'warn' | 'error';

export interface LogEntry {
  // `HH:MM:SS`, or '' for a line without a time.
  time: string;
  // Full `YYYY-MM-DD HH:MM:SS`, for the hover text.
  stamp: string;
  level: LogLevel | null;
  // The label the screen shows: INFO, DEBUG, WARN, ERROR or CRASH.
  label: string;
  message: string;
  // The indented lines under the header, without their indent.
  details: string[];
  // Which part of the app wrote it (`[mcp]`, `[HotSync]`...), lower case; '' when the line names none.
  area: string;
  // The request id (`req:` line), shared by the window, server and MCP entries of one action.
  reqId?: string;
}

const HEADER = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})\s+(OK|INFO|DEBUG|WARN|ERROR|CRASH)\s+(.*)$/;
const AREA = /^\[([\w:. -]{1,40})\]\s*(.*)$/;

const LEVELS: Record<string, { level: LogLevel; label: string }> = {
  OK: { level: 'info', label: 'INFO' },
  INFO: { level: 'info', label: 'INFO' },
  DEBUG: { level: 'debug', label: 'DEBUG' },
  WARN: { level: 'warn', label: 'WARN' },
  ERROR: { level: 'error', label: 'ERROR' },
  CRASH: { level: 'error', label: 'CRASH' },
};

function headerEntry(head: RegExpExecArray): LogEntry {
  const { level, label } = LEVELS[head[3]];
  const area = AREA.exec(head[4]);
  // `[MCP:name]` is the MCP area too.
  const areaName = area ? area[1].split(':')[0].trim().toLowerCase() : '';
  return { time: head[2], stamp: `${head[1]} ${head[2]}`, level, label, message: area ? area[2] : head[4], details: [], area: areaName };
}

// An indented line belongs to the entry above; a `req: id` line also names the request.
function addDetail(entry: LogEntry, detail: string): void {
  entry.details.push(detail);
  if (!entry.reqId && detail.startsWith('req: ')) entry.reqId = detail.slice(5).trim();
}

export function parseLogEntries(text: string): LogEntry[] {
  const entries: LogEntry[] = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const head = HEADER.exec(line);
    if (head) {
      entries.push(headerEntry(head));
      continue;
    }
    const last = entries[entries.length - 1];
    if (/^\s/.test(line) && last) addDetail(last, line.trim());
    else entries.push({ time: '', stamp: '', level: null, label: '', message: line, details: [], area: '' });
  }
  return entries;
}

export type LevelFilter = 'all' | 'warn' | 'error';

export interface LogFilter {
  search?: string;
  // 'warn' keeps warnings and errors.
  level?: LevelFilter;
  // '' keeps every area.
  area?: string;
}

const RANK: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

function passesLevel(entry: LogEntry, level: LevelFilter): boolean {
  if (level === 'all') return true;
  if (!entry.level) return false;
  return RANK[entry.level] >= RANK[level];
}

// Entries that match the level, the area and contain `search` in message, area or details (case-insensitive).
// A plain string is the search alone.
export function filterLogEntries(entries: LogEntry[], filter: string | LogFilter): LogEntry[] {
  const { search = '', level = 'all', area = '' } = typeof filter === 'string' ? { search: filter } : filter;
  const term = search.trim().toLowerCase();
  if (!term && level === 'all' && !area) return entries;
  return entries.filter((e) =>
    passesLevel(e, level)
    && (!area || e.area === area)
    && (!term || e.message.toLowerCase().includes(term) || e.area.includes(term) || e.details.some((d) => d.toLowerCase().includes(term))));
}

// The areas found in the entries, sorted, for the area filter.
export function areasOf(entries: LogEntry[]): string[] {
  return [...new Set(entries.map((e) => e.area).filter(Boolean))].sort();
}

// How many error or crash entries a log holds (the Runtime errors tab badge).
export function countErrors(entries: LogEntry[]): number {
  return entries.filter((e) => e.level === 'error').length;
}
