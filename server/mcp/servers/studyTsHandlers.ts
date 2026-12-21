import path from 'path';
import type { PrismaClient } from '@prisma/client';
import type { McpToolDefinition } from './BaseMcpServer.js';
import { READ_TOOLS, createReadTool } from './readTools.js';
import { NOTEBOOK_TOOLS, createNotebookTools } from './notebookTools.js';
import { createSqliteTools } from './sqliteTools.js';
import { COURSE_AUTHOR_TOOLS, createCourseAuthorTools } from './courseAuthorTools.js';
import { EXAM_TOOLS, createExamTools } from './examTools.js';
import { createContentStore } from '../../utils/contentStore.js';
import { listCourseFiles } from '../../ai/courseFiles.js';
import { attachmentReadError, readAttachment } from '../../ai/readAttachment.js';
import { DATA_ROOT } from '../../runtime/appPaths.js';

// This module has no entry-point check, so the app server can import it without starting a stdio server.
export const STUDYTS_TOOLS: McpToolDefinition[] = [
  ...READ_TOOLS,
  ...EXAM_TOOLS,
  ...NOTEBOOK_TOOLS,
  ...COURSE_AUTHOR_TOOLS,
];

export type StudyTsToolHandler = (args: Record<string, unknown>) => Promise<unknown>;

// The database owner runs these handlers for both the in-app assistant and external AI clients.
export function createStudyTsHandlers(prisma: PrismaClient, dataDir: string = path.resolve(DATA_ROOT, 'data'), allowLocalAttachmentPaths = false): Record<string, StudyTsToolHandler> {
  const notebooks = createNotebookTools(path.resolve(dataDir, 'notebooks'));
  const sqlite = createSqliteTools(prisma);
  const author = createCourseAuthorTools(dataDir, createContentStore(dataDir, prisma));
  const exam = createExamTools();

  const attachment = (args: Record<string, unknown>) => readAttachment(prisma, args, allowLocalAttachmentPaths);
  const sourcedWrite = (write: StudyTsToolHandler): StudyTsToolHandler => async (args) => {
    if (args.sourceAttachment !== undefined) {
      const source = args.sourceAttachment;
      if (!source || typeof source !== 'object' || Array.isArray(source)) {
        throw attachmentReadError('sourceAttachment must be an object with {fileId}, {filePath}, or {name, base64}');
      }
      await attachment({ courseId: args.courseId, ...source });
    }
    return write(args);
  };
  return {
    // The one read tool; its sources are the existing handlers
    studyts_read: createReadTool({
      courses: () => author.listCourses(),
      course_files: (args) => {
        if (typeof args.courseId !== 'string' || !args.courseId) throw new Error('courseId is required');
        return listCourseFiles(prisma, args.courseId);
      },
      attachment,
      lectures: (args) => sqlite.listTopics({ course_id: args.courseId }),
      tables: () => sqlite.describeDbSchema(),
      sql: (args) => sqlite.queryCourseDb(args),
      exam_banks: (args) => exam.list_exam_banks(args),
      unanswered_questions: (args) => exam.list_unanswered_questions(args),
      exam_source: (args) => exam.read_exam_source(args),
      notebooks: () => notebooks.listNotebooks(),
      search_notes: (args) => notebooks.querySources(args),
    }),

    // Question bank writes: the same store the app's HTTP routes use
    ...exam,

    upsert_note: (args) => notebooks.sendSnippet(args),

    // Course authoring
    upsert_course: (args) => author.saveCourse(args),
    upsert_lecture: sourcedWrite(author.saveLecture),
    upsert_animated_lecture: sourcedWrite(author.writeVisualLecture),
    import_course_file: (args) => author.importCourseFile(args),
    add_lesson: (args) => author.addLesson(args),
  };
}
