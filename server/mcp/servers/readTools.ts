import type { McpToolDefinition } from './BaseMcpServer.js';
import { visualLectureDescription } from './visualLectureGuide.js';

type Args = Record<string, unknown>;
type Handler = (args: Args) => Promise<unknown>;

// The one MCP read tool. Reads cannot break anything, so they share a single entry point; every write keeps its own typed tool.
export const READ_TOOLS: McpToolDefinition[] = [
  {
    name: 'studyts_read',
    description:
      'Reads StudyTs data. Use guide for VisualSpec, course_files to list files, attachment to verify source text. Stop on attachment errors.',
    inputSchema: {
      type: 'object',
      properties: {
        what: {
          type: 'string',
          enum: ['courses', 'course_files', 'attachment', 'lectures', 'tables', 'sql', 'exam_banks', 'unanswered_questions', 'exam_source', 'notebooks', 'search_notes', 'guide'],
        },
        courseId: { type: 'string', description: 'Course for files, lectures and exams.' },
        fileId: { type: 'string', description: 'Saved ID from course_files.' },
        filePath: { type: 'string', description: 'Absolute path for local stdio.' },
        name: { type: 'string', description: 'Name for inline bytes.' },
        base64: { type: 'string', description: 'File bytes paired with name.' },
        slug: { type: 'string', description: 'exam_source: bank slug' },
        pages: { type: 'string', description: 'exam_source: e.g. "2" or "1-3,5". Default: all.' },
        sql: { type: 'string', description: 'sql: one SELECT. Call what=tables first for the names.' },
        rawStrings: { type: 'boolean', description: 'sql: do not truncate long values' },
        query: { type: 'string', description: 'search_notes: search term' },
        limit: { type: 'number', description: 'search_notes: maximum snippets (default 5)' },
      },
      required: ['what'],
    },
  },
];

export interface ReadSources {
  courses: Handler;
  lectures: Handler;
  course_files?: Handler;
  attachment?: Handler;
  tables: Handler;
  sql: Handler;
  exam_banks: Handler;
  unanswered_questions: Handler;
  exam_source: Handler;
  notebooks: Handler;
  search_notes: Handler;
}

// The handler of studyts_read: picks the source for `what` and passes the arguments on unchanged.
export function createReadTool(sources: ReadSources): Handler {
  const table: Record<string, Handler> = {
    ...Object.fromEntries(Object.entries(sources).filter(([, handler]) => handler !== undefined)),
    guide: async () => ({ guide: visualLectureDescription() }),
  };
  return async (args) => {
    const what = String(args.what);
    const read = Object.hasOwn(table, what) ? table[what] : undefined;
    if (!read) throw new Error(`Unknown what '${what}'. Use one of: ${Object.keys(table).join(', ')}`);
    return read(args);
  };
}
