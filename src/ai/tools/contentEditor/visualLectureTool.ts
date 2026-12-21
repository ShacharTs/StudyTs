import type { AiTool } from '@core/shared/aiTypes';
import { visualLectureGuide, VISUAL_SPEC_DESCRIPTION } from '@core/aiTools/visualLectureGuide';
import { auditVisualSpec, buildVisualLectureSpec } from '@core/aiTools/visualLectureSpec';
import { isRecord } from '@core/shared/valueHelpers';
import type { VisualSpec } from '@core/types/visualSpec';
import type { ToolExecutionResult } from '../../toolExecutionResult';
import { sendContentEditorRequest } from './contentEditorRequest';

const ALREADY_EXISTS = 'already exists';

export const VISUAL_LECTURE_TOOLS: AiTool[] = [
  {
    type: 'function',
    function: {
      name: 'content_editor_visual_lecture',
      description: 'Publishes a custom animated lecture into a course. ' + visualLectureGuide(),
      parameters: {
        type: 'object',
        properties: {
          courseId: { type: 'string', description: 'Existing course id' },
          weekKey: { type: 'string', description: 'Existing week key' },
          section: { type: 'string', enum: ['lectures', 'practice'], description: 'Defaults to lectures' },
          topicId: { type: 'string', description: 'Lowercase kebab-case topic id' },
          title: { type: 'string', description: 'Lecture title' },
          spec: { type: 'object', description: VISUAL_SPEC_DESCRIPTION },
        },
        required: ['courseId', 'weekKey', 'topicId', 'title', 'spec'],
      },
    },
  },
];

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

async function failureMessage(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
  return typeof body?.error === 'string' ? body.error : `Request failed with status ${res.status}`;
}

async function saveSpec(target: Record<string, string>, spec: VisualSpec, fetchImpl: typeof fetch): Promise<ToolExecutionResult> {
  const res = await fetchImpl('/api/content-editor/topic-visual', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...target, spec }),
  });
  if (!res.ok) return { success: false, error: await failureMessage(res) };
  const data: unknown = await res.json().catch(() => ({}));
  const audit = auditVisualSpec(spec);
  const hasWarnings = Boolean(audit.layoutWarnings || audit.styleWarnings);
  return { success: true, data: hasWarnings ? { ...(isRecord(data) ? data : { result: data }), audit } : data };
}

interface LectureRequest {
  target: Record<string, string>;
  title: string;
  spec: VisualSpec;
}

function readRequest(args: Record<string, unknown>): LectureRequest | { error: string } {
  const target = { courseId: text(args.courseId), weekKey: text(args.weekKey), section: text(args.section) || 'lectures', topicId: text(args.topicId) };
  const title = text(args.title);
  if (!target.courseId || !target.weekKey || !target.topicId || !title) return { error: 'courseId, weekKey, topicId and title are required' };
  const built = buildVisualLectureSpec(args);
  return 'error' in built ? built : { target, title, spec: built.spec };
}

export async function executeVisualLectureTool(args: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<ToolExecutionResult> {
  const request = readRequest(args);
  if ('error' in request) return { success: false, error: request.error };
  const { target, title, spec } = request;

  const created = await sendContentEditorRequest(
    '/api/content-editor/topic',
    { ...target, action: 'create', topic: { id: target.topicId, title: { en: title }, contentType: 'stepPlayer' } },
    fetchImpl,
  );
  // Publishing again to the same topic is an update, not an error.
  if (!created.ok && !created.error?.includes(ALREADY_EXISTS)) return { success: false, error: created.error };
  return saveSpec(target, spec, fetchImpl);
}
