/** HTTP surface for question banks, their PDF sources, AI solving, and generated practice exams. Store and extraction do the work; handlers only check input and map errors. */
import { Router, type Request, type Response } from 'express';
import express from 'express';
import { createHash } from 'node:crypto';
import { route } from '../utils/routeHandler.js';
import { assertValidExtension, assertValidMagicBytes, InvalidUploadError } from '../../vite-plugins/uploadValidation.js';
import { API_PATHS } from '../../src/core/shared/apiPaths.js';
import type { ClearScope, ExamBank, ExamBankQuestion } from '../../src/core/shared/examBank.js';
import type { AiTextClient } from '../exams/aiTextClient.js';
import type { SuppliedAiCredentials } from '../exams/aiTextClient.js';
import {
  findBySha256,
  claimSlug,
  listBanks,
  readBank,
  readSettledBank,
  writeBank,
  saveSource,
  deleteBank,
  updateQuestion,
  replaceExtraction,
  addTypedQuestions,
  readSource,
  hasUsableKey,
  inTurn,
} from '../exams/bankStore.js';
import { clearHistory, recordAttempts, setMarksForQuestions, setQuestionFlag, setQuestionMarks } from '../exams/bankMarks.js';
import { readStudySettings, writeStudySettings } from '../exams/studySettings.js';
import { extractBank } from '../exams/bankExtract.js';
import { generateExam, saveGeneratedExam, listGeneratedExams, readGeneratedExam } from '../exams/bankGenerate.js';
import { removeUnusedPictures } from '../exams/questionPictures.js';
import { createExamBackupRouter } from './examBackup.js';
import { attemptsProblem, editBodyProblem, editPatch, figureBodyProblem, generateBodyProblem, gradeAnswerProblem, typedQuestionsProblem, importHeaderProblem, keyProblem, unsupportedImport, uploadCourseId } from './examBankRequests.js';
import { createExamDraftRouter } from './examDrafts.js';
import { writeDraft } from '../exams/draftStore.js';
import { readCourseTrash, restoreQuestion, trashQuestion, trashQuestions } from '../exams/bankTrash.js';

import { AiError, CLEAR_SCOPES, courseIdOf, decodedHeader, guardAi, isPlainBody, pagesOf, parseSolveReply, readSourcePdf, sendError, solvePrompt, suppliedAiFrom, isIdList, gradePrompt, parseGradeReply } from './examBankSupport.js';
import { errorMessage } from '../../src/core/shared/valueHelpers.js';
import { scopedLog } from '../utils/log.js';

const examsLog = scopedLog('exams');

const MAX_PDF_BYTES = 25 * 1024 * 1024;
const uploadRawParser = express.raw({ type: ['application/pdf', 'application/octet-stream'], limit: MAX_PDF_BYTES });

// The route is mounted under /api, so the paths here are the API path with that prefix removed.
const base = API_PATHS.examBank.slice('/api'.length);

// The source is saved first for a draft and after the bank otherwise; either way a failure leaves no half import.
// After an edit: send the question as it is now stored.
async function respondWithQuestion(res: Response, slug: string, questionId: string): Promise<void> {
  const updated = (await readBank(slug)).questions.find((entry) => entry.id === questionId);
  res.json({ question: updated });
}

async function saveImport(slug: string, bank: ExamBank, pdf: Buffer, draft: boolean): Promise<void> {
  if (draft) {
    await saveSource(slug, pdf);
    await writeDraft(slug, bank);
    return;
  }
  await writeBank(slug, bank);
  try {
    await saveSource(slug, pdf);
  } catch (error) {
    // A bank without its source cannot be re-parsed, so the bank is rolled back instead of left half-imported.
    await deleteBank(slug);
    throw error;
  }
}

export function createExamBankRouter(getAi: (supplied: SuppliedAiCredentials) => AiTextClient): Router {
  const router = Router();
  // First, so "export" is never read as a bank slug.
  router.use(createExamBackupRouter(base));
  // Also first, so "drafts" is never read as a bank slug.
  router.use(createExamDraftRouter(base));
  const ai = (supplied: SuppliedAiCredentials): AiTextClient => guardAi(getAi(supplied), supplied.apiKey);

  router.get(base, route(async (_req: Request, res: Response) => {
    try {
      res.json(await listBanks());
    } catch (error) {
      sendError(res, error);
    }
  }));

  // Registered before /:slug so the literal "generated" path is never read as a bank slug.
  router.get(`${base}/generated`, route(async (_req: Request, res: Response) => {
    try {
      res.json(await listGeneratedExams());
    } catch (error) {
      sendError(res, error);
    }
  }));

  router.get(`${base}/generated/:id`, route(async (req: Request, res: Response) => {
    try {
      res.json(await readGeneratedExam(req.params.id));
    } catch (error) {
      sendError(res, error);
    }
  }));

  // Import is PDF only in v1. Checks run before any AI call, and the source is only saved once the bank is written.
  router.post(`${base}/import`, uploadRawParser, route(async (req: Request, res: Response) => {
    const headerProblem = importHeaderProblem(req);
    if (headerProblem) return void res.status(400).json({ error: headerProblem });
    const autoSolve = req.header('x-auto-solve') !== 'false';
    try {
      const supplied = suppliedAiFrom(req);
      const name = decodedHeader(req.header('x-upload-filename') as string);
      const courseId = uploadCourseId(req);

      const extension = assertValidExtension(name);
      const unsupported = unsupportedImport(extension);
      if (unsupported) return void res.status(415).json({ error: unsupported });
      assertValidMagicBytes(req.body, extension);

      const sha256 = createHash('sha256').update(req.body).digest('hex');
      const existing = await findBySha256(sha256, courseId);
      if (existing) return void res.status(409).json({ error: 'This PDF was already imported', slug: existing });

      // A draft waits for review. It is never auto-solved: those answers would skip the review.
      const draft = req.header('x-draft') === 'true';
      const pages = await pagesOf(req.body);
      const slug = await claimSlug(name, new Date());
      const { bank, warnings } = await extractBank({
        pages,
        filename: name,
        sha256,
        courseId,
        autoSolveMissingAnswers: autoSolve && !draft,
        client: ai(supplied),
      });
      await saveImport(slug, bank, req.body, draft);
      res.json({ slug, warnings });
    } catch (error) {
      if (error instanceof InvalidUploadError) {
        const status = /^Could not read/.test(error.message) ? 422 : 400;
        return void res.status(status).json({ error: error.message });
      }
      sendError(res, error);
    }
  }));

  router.post(`${base}/generate`, route(async (req: Request, res: Response) => {
    const body = isPlainBody(req.body) ? req.body : {};
    const bodyProblem = generateBodyProblem(body);
    if (bodyProblem) return void res.status(400).json({ error: bodyProblem });
    const { bankSlugs, mode, multipleChoice, openEnded, persist = true } = body as {
      bankSlugs: string[]; mode: string; multipleChoice: number; openEnded: number; persist?: boolean;
    };

    try {
      const supplied = suppliedAiFrom(req);
      const banks: ExamBank[] = [];
      for (const slug of new Set<string>(bankSlugs)) {
        try {
          banks.push(await readBank(slug));
        } catch (error) {
          return void res.status(400).json({ error: `Exam bank "${slug}" could not be used: ${errorMessage(error)}` });
        }
      }
      const { exam, warnings } = await generateExam({ banks, mode: mode as 'original' | 'generated' | 'mix', multipleChoice, openEnded, client: ai(supplied) });
      // Questions written for one practice session are not kept on disk.
      if (persist) await saveGeneratedExam(exam);
      res.json({ exam, warnings });
    } catch (error) {
      sendError(res, error);
    }
  }));

  // Registered before /:slug so the literal "settings" path is never read as a bank slug.
  router.get(`${base}/settings`, route(async (req: Request, res: Response) => {
    const courseId = courseIdOf(req);
    if (!courseId) return void res.status(400).json({ error: 'courseId is required' });
    try {
      res.json(await readStudySettings(courseId));
    } catch (error) {
      sendError(res, error);
    }
  }));

  router.put(`${base}/settings`, route(async (req: Request, res: Response) => {
    const courseId = courseIdOf(req);
    if (!courseId) return void res.status(400).json({ error: 'courseId is required' });
    try {
      res.json(await writeStudySettings(courseId, req.body));
    } catch (error) {
      sendError(res, error);
    }
  }));

  // Deleted questions of one course. Also before /:slug. Reading it purges what is older than 30 days.
  router.get(`${base}/trash`, route(async (req: Request, res: Response) => {
    const courseId = courseIdOf(req);
    if (!courseId) return void res.status(400).json({ error: 'courseId is required' });
    try {
      const { entries, purged } = await readCourseTrash(courseId);
      // The entries are already gone, so a picture that could not be removed is only logged.
      for (const question of purged) {
        await removeUnusedPictures(question).catch((error: unknown) => examsLog.warn(`Pictures of question "${question.id}" were not removed`, undefined, error));
      }
      res.json({ entries });
    } catch (error) {
      sendError(res, error);
    }
  }));

  router.post(`${base}/trash/:slug/:questionId/restore`, route(async (req: Request, res: Response) => {
    try {
      await restoreQuestion(req.params.slug, req.params.questionId);
      res.json({ restored: req.params.questionId });
    } catch (error) {
      sendError(res, error);
    }
  }));

  router.get(`${base}/:slug`, route(async (req: Request, res: Response) => {
    try {
      res.json(await readSettledBank(req.params.slug));
    } catch (error) {
      sendError(res, error);
    }
  }));

  // The PDF a bank was read from, for showing it inside the app. The store refuses a slug that would leave its folder.
  router.get(`${base}/:slug/source`, route(async (req: Request, res: Response) => {
    try {
      const pdf = await readSource(req.params.slug);
      res.type('application/pdf').send(pdf);
    } catch (error) {
      sendError(res, error);
    }
  }));

  router.delete(`${base}/:slug`, route(async (req: Request, res: Response) => {
    try {
      await deleteBank(req.params.slug);
      res.json({ removed: req.params.slug });
    } catch (error) {
      sendError(res, error);
    }
  }));

  // Reruns extraction from the saved PDF. The new bank is only written after extraction succeeds, so a failure keeps the old one.
  router.post(`${base}/:slug/reparse`, route(async (req: Request, res: Response) => {
    const flag = req.body?.autoSolveMissingAnswers ?? true;
    if (typeof flag !== 'boolean') return void res.status(400).json({ error: 'autoSolveMissingAnswers must be true or false' });
    try {
      const supplied = suppliedAiFrom(req);
      const existing = await readBank(req.params.slug);
      const pdf = await readSourcePdf(req.params.slug);
      const { bank, warnings } = await extractBank({
        pages: await pagesOf(pdf),
        filename: existing.source.filename,
        sha256: existing.source.sha256,
        subject: existing.source.subject,
        courseId: existing.source.courseId,
        autoSolveMissingAnswers: flag,
        client: ai(supplied),
      });
      // A reading that found nothing is a failed reading; writing it would empty the bank.
      if (bank.questions.length === 0) return void res.status(502).json({ error: 'No question came out of the PDF, so the bank is unchanged', code: 'emptyExtraction' });
      await replaceExtraction(req.params.slug, bank);
      res.json({ slug: req.params.slug, warnings });
    } catch (error) {
      if (error instanceof InvalidUploadError) {
        const status = /^Could not read/.test(error.message) ? 422 : 409;
        return void res.status(status).json({ error: error.message });
      }
      sendError(res, error);
    }
  }));

  // Asks AI for one answer. Only a question with no key is solved; an original key is never overwritten.
  router.post(`${base}/:slug/questions/:questionId/solve`, route(async (req: Request, res: Response) => {
    const { slug, questionId } = req.params;
    try {
      const supplied = suppliedAiFrom(req);
      const bank = await readBank(slug);
      const question = bank.questions.find((entry) => entry.id === questionId);
      if (!question) return void res.status(404).json({ error: `Unknown question "${questionId}"` });
      if (hasUsableKey(question)) return void res.status(409).json({ error: 'This question already has an answer key' });

      const reply = await ai(supplied).complete(solvePrompt(question));
      let patch: Partial<ExamBankQuestion>;
      try {
        patch = parseSolveReply(question, reply);
      } catch (error) {
        // Tagged so the client can tell a bad reply for this question from a provider outage (both are 502).
        if (error instanceof AiError) return void res.status(502).json({ error: error.message, code: 'unusableReply' });
        throw error;
      }
      // An AI key is a suggestion until the user checks it, so it stays unchecked for the Looks right prompt.
      await updateQuestion(slug, questionId, { ...patch, origin: 'aiSolved', answerChecked: false });
      await respondWithQuestion(res, slug, questionId);
    } catch (error) {
      sendError(res, error);
    }
  }));

  // Asks AI how an open answer did. Nothing is saved: the grade the student picks goes to the attempts route.
  router.post(`${base}/:slug/questions/:questionId/grade`, route(async (req: Request, res: Response) => {
    const { slug, questionId } = req.params;
    const answer: unknown = req.body?.answer;
    const answerProblem = gradeAnswerProblem(answer);
    if (answerProblem) return void res.status(400).json({ error: answerProblem });
    try {
      const supplied = suppliedAiFrom(req);
      const question = (await readBank(slug)).questions.find((entry) => entry.id === questionId);
      if (!question) return void res.status(404).json({ error: `Unknown question "${questionId}"` });
      if (question.type !== 'openEnded' || question.solution === null) {
        return void res.status(409).json({ error: 'Only an open question with a model answer can be graded' });
      }
      const reply = await ai(supplied).complete(gradePrompt(question, answer as string));
      try {
        res.json(parseGradeReply(question, reply));
      } catch (error) {
        if (error instanceof AiError) return void res.status(502).json({ error: error.message, code: 'unusableReply' });
        throw error;
      }
    } catch (error) {
      sendError(res, error);
    }
  }));

  // Hand-set multiple-choice key. Needs no AI, so it is the way to finish a bank without a key.
  // The user decided this answer, so origin is 'original' even when the question was AI-solved before.
  // Edits one question. Any subset of EDITABLE_FIELDS may be sent. Setting a key or solution is the user's decision,
  // so it marks the answer as original and checked, unless the body says otherwise.
  router.patch(`${base}/:slug/questions/:questionId`, route(async (req: Request, res: Response) => {
    const { slug, questionId } = req.params;
    const body = isPlainBody(req.body) ? req.body : {};
    const keys = Object.keys(body).filter((key) => body[key] !== undefined);
    const bodyProblem = editBodyProblem(body, keys);
    if (bodyProblem) return void res.status(400).json({ error: bodyProblem });
    try {
      const bank = await readBank(slug);
      const question = bank.questions.find((entry) => entry.id === questionId);
      if (!question) return void res.status(404).json({ error: `Unknown question "${questionId}"` });
      const answerProblem = keyProblem(question, body.correctAnswer);
      if (answerProblem) return void res.status(400).json({ error: answerProblem });
      await updateQuestion(slug, questionId, editPatch(body, keys));
      await respondWithQuestion(res, slug, questionId);
    } catch (error) {
      sendError(res, error);
    }
  }));

  // The bank's selected questions, in one request each, so a bank is written once and not once per question.
  router.post(`${base}/:slug/questions/bulk-delete`, route(async (req: Request, res: Response) => {
    const ids: unknown = req.body?.questionIds;
    if (!isIdList(ids)) return void res.status(400).json({ error: 'questionIds must be a list of question ids' });
    try {
      await trashQuestions(req.params.slug, ids);
      res.json({ removed: ids });
    } catch (error) {
      sendError(res, error);
    }
  }));

  router.post(`${base}/:slug/questions/bulk-marks`, route(async (req: Request, res: Response) => {
    const ids: unknown = req.body?.questionIds;
    const marks: unknown = req.body?.marks;
    if (!isIdList(ids) || !isPlainBody(marks)) return void res.status(400).json({ error: 'questionIds and marks are required' });
    try {
      await setMarksForQuestions(req.params.slug, ids, marks);
      res.json({ marked: ids });
    } catch (error) {
      sendError(res, error);
    }
  }));

  // Moves one question, with its marks, history and pictures, to the trash.
  router.delete(`${base}/:slug/questions/:questionId`, route(async (req: Request, res: Response) => {
    const { slug, questionId } = req.params;
    try {
      await trashQuestion(slug, questionId);
      res.json({ removed: questionId });
    } catch (error) {
      sendError(res, error);
    }
  }));

  // Flags a question for later practice. Flagging is a study mark, so attempts and the last result are untouched.
  router.patch(`${base}/:slug/questions/:questionId/learning`, route(async (req: Request, res: Response) => {
    const { slug, questionId } = req.params;
    const flagged: unknown = req.body?.flagged;
    if (typeof flagged !== 'boolean') return void res.status(400).json({ error: 'flagged must be true or false' });
    try {
      await setQuestionFlag(slug, questionId, flagged);
      await respondWithQuestion(res, slug, questionId);
    } catch (error) {
      sendError(res, error);
    }
  }));

  // The student's own marks on one question. Any subset may be sent, and null clears one.
  router.patch(`${base}/:slug/questions/:questionId/marks`, route(async (req: Request, res: Response) => {
    const { slug, questionId } = req.params;
    try {
      await setQuestionMarks(slug, questionId, isPlainBody(req.body) ? req.body : {});
      await respondWithQuestion(res, slug, questionId);
    } catch (error) {
      sendError(res, error);
    }
  }));

  // Questions the student typed or pasted. No AI and no file: they go straight into the course's own bank.
  router.post(`${base}/questions`, route(async (req: Request, res: Response) => {
    const courseId: unknown = req.body?.courseId;
    const questions: unknown = req.body?.questions;
    const typedProblem = typedQuestionsProblem(courseId, questions);
    if (typedProblem) return void res.status(400).json({ error: typedProblem });
    try {
      res.json(await addTypedQuestions(courseId as string, questions as Record<string, unknown>[]));
    } catch (error) {
      sendError(res, error);
    }
  }));

  router.post(`${base}/history/clear`, route(async (req: Request, res: Response) => {
    const courseId: unknown = req.body?.courseId;
    const scope: unknown = req.body?.scope;
    if (typeof courseId !== 'string' || courseId === '') return void res.status(400).json({ error: 'courseId is required' });
    if (!CLEAR_SCOPES.has(scope)) return void res.status(400).json({ error: 'scope must be "results", "marks" or "all"' });
    try {
      res.json({ cleared: await clearHistory(courseId, scope as ClearScope) });
    } catch (error) {
      sendError(res, error);
    }
  }));

  // One finished practice run: every answer in one request, so the counts move together or not at all.
  router.post(`${base}/:slug/attempts`, route(async (req: Request, res: Response) => {
    const { slug } = req.params;
    const list: unknown = req.body?.attempts;
    const listProblem = attemptsProblem(list);
    if (listProblem) return void res.status(400).json({ error: listProblem });
    const attempts = list as Parameters<typeof recordAttempts>[1];
    try {
      const { courseId } = (await readBank(slug)).source;
      const examDate = courseId ? (await readStudySettings(courseId)).examDate : undefined;
      await recordAttempts(slug, attempts, { examDate });
      res.json({ recorded: attempts.length });
    } catch (error) {
      sendError(res, error);
    }
  }));

  // Attaches an image to one question by its /assets/ path. Upload is a later step; the path and its checks are the contract.
  router.post(`${base}/:slug/figures`, route(async (req: Request, res: Response) => {
    const { slug } = req.params;
    const { questionId, src, caption, page } = isPlainBody(req.body) ? req.body : {};
    const figureProblem = figureBodyProblem(questionId, src);
    if (figureProblem) return void res.status(400).json({ error: figureProblem });
    try {
      await inTurn(slug, async () => {
        const bank = await readBank(slug);
        const question = bank.questions.find((entry) => entry.id === questionId);
        if (!question) throw Object.assign(new Error(`Unknown question "${String(questionId)}"`), { status: 404 });
        // The body is untyped, so the casts only satisfy the compiler; updateQuestion's validator checks the real types.
        const figure = {
          kind: 'image' as const,
          src: src as string,
          ...(caption !== undefined ? { caption: caption as string } : {}),
          ...(page !== undefined ? { page: page as number } : {}),
        };
        await updateQuestion(slug, questionId as string, { figures: [...(question.figures ?? []), figure] });
      });
      await respondWithQuestion(res, slug, questionId as string);
    } catch (error) {
      if ((error as { status?: number }).status === 404) {
        return void res.status(404).json({ error: (error as Error).message });
      }
      sendError(res, error);
    }
  }));

  return router;
}
