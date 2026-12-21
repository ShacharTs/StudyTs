/** Routes for imported questions that wait for review. */
import { Router, type Request, type Response } from 'express';
import { route } from '../utils/routeHandler.js';
import { UnknownDraftError, DRAFT_FIELDS, acceptDrafts, discardDrafts, listDrafts, patchDraftQuestion, viewDraft } from '../exams/draftStore.js';
import { SLUG } from '../exams/bankStore.js';
import { PLAIN_COURSE_ID, courseIdOf, isIdList, isPlainBody, sendError } from './examBankSupport.js';

type Handler = (req: Request, res: Response) => Promise<unknown>;

// One place turns the slug check and a missing draft into their status codes.
const draftRoute = (handle: Handler) => route(async (req: Request, res: Response) => {
  if (req.params.slug !== undefined && !SLUG.test(req.params.slug)) return void res.status(400).json({ error: 'Invalid draft name' });
  try {
    await handle(req, res);
  } catch (error) {
    if (error instanceof UnknownDraftError) return void res.status(404).json({ error: error.message });
    sendError(res, error);
  }
});

const idsRoute = (act: (slug: string, ids: string[]) => Promise<unknown>) => draftRoute(async (req, res) => {
  const ids: unknown = req.body?.questionIds;
  if (!isIdList(ids)) return void res.status(400).json({ error: 'questionIds are required' });
  res.json(await act(req.params.slug, ids));
});

export function createExamDraftRouter(base: string): Router {
  const router = Router();
  router.get(`${base}/drafts`, draftRoute(async (req, res) => {
    const courseId = courseIdOf(req);
    if (!courseId || !PLAIN_COURSE_ID.test(courseId)) return void res.status(400).json({ error: 'courseId is required' });
    res.json(await listDrafts(courseId));
  }));
  router.get(`${base}/drafts/:slug`, draftRoute(async (req, res) => res.json(await viewDraft(req.params.slug))));
  router.patch(`${base}/drafts/:slug/questions/:questionId`, draftRoute(async (req, res) => {
    const body = isPlainBody(req.body) ? req.body : {};
    const keys = Object.keys(body);
    if (keys.length === 0 || keys.some((key) => !DRAFT_FIELDS.has(key))) {
      return void res.status(400).json({ error: `Send only: ${[...DRAFT_FIELDS].join(', ')}` });
    }
    await patchDraftQuestion(req.params.slug, req.params.questionId, body);
    res.json(await viewDraft(req.params.slug));
  }));
  router.post(`${base}/drafts/:slug/accept`, idsRoute(acceptDrafts));
  router.post(`${base}/drafts/:slug/discard`, idsRoute(discardDrafts));
  return router;
}
