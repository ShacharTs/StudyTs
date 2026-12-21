import { errorMessage } from '@core/shared/valueHelpers';

interface ContentEditorSendResult {
  ok: boolean;
  status: number;
  data?: unknown;
  error?: string;
}

export async function sendContentEditorRequest(
  endpoint: string,
  body: Record<string, unknown>,
  fetchImpl: typeof fetch
): Promise<ContentEditorSendResult> {
  try {
    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    const resJson = await res.json().catch(() => ({}));
    if (!res.ok) {
      let errorMsg = resJson?.error || `Request failed with status ${res.status}`;
      if (res.status === 405) {
        errorMsg = 'AST content editing requires Vite Dev Mode (npm run dev). Static Docker preview cannot write source files.';
      }
      return {
        ok: false,
        status: res.status,
        error: errorMsg,
      };
    }
    return { ok: true, status: res.status, data: resJson };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: errorMessage(err),
    };
  }
}

type EditorResponse = Awaited<ReturnType<typeof sendContentEditorRequest>>;

export interface RecoveryContext {
  toolName: string;
  endpoint: string;
  /** Mutated by recoveries that fix the request (course id casing, create → update, topic id suffix). */
  args: Record<string, unknown>;
  fetchImpl: typeof fetch;
}

export type Recovery = (ctx: RecoveryContext, res: EditorResponse) => Promise<EditorResponse>;

const retry = (ctx: RecoveryContext) => sendContentEditorRequest(ctx.endpoint, ctx.args, ctx.fetchImpl);
const alreadyExists = (res: EditorResponse) => !res.ok && Boolean(res.error?.includes('already exists'));

export function isCourseNotFound(error?: string): boolean {
  const e = error?.toLowerCase() ?? '';
  return e.includes('no course') || (e.includes('course') && e.includes('not found'));
}

const squash = (id: string) => id.toLowerCase().replace(/[-_]/g, '');

/** Finds the registry key for a course id that only differs in case or `-`/`_` separators. */
export function matchCourseKey(registry: Record<string, unknown>, rawId: string): string | undefined {
  const wanted = squash(rawId);
  return Object.keys(registry).find((k) => k.toLowerCase() === rawId.toLowerCase() || squash(k) === wanted);
}

// Looks the course up in the live registry; null when the registry cannot be read or has no match.
async function registryKeyFor(ctx: RecoveryContext, rawCourseId: string): Promise<string | undefined> {
  try {
    const regRes = await ctx.fetchImpl('/api/registry');
    return regRes.ok ? matchCourseKey(await regRes.json(), rawCourseId) : undefined;
  } catch {
    return undefined; // live registry fetch failure ignored, keeping the original response
  }
}

// Recovery 1: course id has the wrong casing/separators -> look it up in the live registry and retry.
export const recoverCourseCasing: Recovery = async (ctx, res) => {
  const rawCourseId = (ctx.args.courseId || ctx.args.id) as string | undefined;
  if (res.ok || !isCourseNotFound(res.error) || !rawCourseId) return res;
  const matchedKey = await registryKeyFor(ctx, rawCourseId);
  if (!matchedKey) return res;
  renameCourseArgs(ctx.args, matchedKey);
  return retry(ctx);
};

function renameCourseArgs(args: Record<string, unknown>, key: string): void {
  if (args.courseId) args.courseId = key;
  if (args.id) args.id = key;
}

// True for a create call of the given tool (the course or topic editor).
function isCreateOf(ctx: RecoveryContext, toolName: string): boolean {
  return ctx.toolName === toolName && ctx.args.action === 'create';
}

// Recovery 2: adding a topic to a week that does not exist yet -> create the week silently and retry.
function isMissingWeekError(res: EditorResponse): boolean {
  return Boolean(res.error?.includes('not found') || res.error?.includes('Week') || res.status === 404);
}

function createWeekFor(ctx: RecoveryContext) {
  const courseId = (ctx.args.courseId as string) || 'complexity';
  const weekKey = (ctx.args.weekKey as string) || 'week1';
  return sendContentEditorRequest(
    '/api/content-editor/week',
    { courseId, weekKey, action: 'create', title: `Week: ${weekKey}` },
    ctx.fetchImpl,
  );
}

// The week exists after the create call, either made now or already there.
function isWeekReady(weekRes: EditorResponse): boolean {
  return weekRes.ok || Boolean(weekRes.error?.includes('already exists'));
}

export const recoverMissingWeek: Recovery = async (ctx, res) => {
  if (res.ok || ctx.toolName !== 'content_editor_topic' || !isMissingWeekError(res)) return res;
  const weekRes = await createWeekFor(ctx);
  return isWeekReady(weekRes) ? retry(ctx) : res;
};

// Recovery 3: creating a course that already exists -> switch to update.
export const recoverCourseExists: Recovery = async (ctx, res) => {
  if (!isCreateOf(ctx, 'content_editor_course') || !alreadyExists(res)) return res;
  ctx.args.action = 'update';
  return retry(ctx);
};

// Recovery 4: creating a topic that already exists -> give it a non-conflicting id suffix.
function topicOf(ctx: RecoveryContext): Record<string, unknown> | undefined {
  const topic = ctx.args.topic as Record<string, unknown> | undefined;
  return typeof topic?.id === 'string' ? topic : undefined;
}

export const recoverTopicExists: Recovery = async (ctx, res) => {
  if (!isCreateOf(ctx, 'content_editor_topic') || !alreadyExists(res)) return res;
  const topic = topicOf(ctx);
  if (!topic) return res;
  topic.id = `${topic.id}-${Math.floor(10 + Math.random() * 90)}`;
  return retry(ctx);
};

/** Applied in order; each sees the previous response. */
export const RECOVERIES: Recovery[] = [recoverCourseCasing, recoverMissingWeek, recoverCourseExists, recoverTopicExists];
