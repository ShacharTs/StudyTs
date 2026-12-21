import { Router, type Request, type Response } from 'express';
import {
  ATTACHMENT_POLICY,
  validateAttachmentBatch,
  type AttachmentCandidate,
  type AttachmentVerdict,
} from '../../src/core/shared/attachmentPolicy.js';

import { route } from '../utils/routeHandler.js';
import { decodeAttachmentBytes, readAttachment } from '../ai/readAttachment.js';
import { saveCourseFile } from '../ai/courseFiles.js';
import type { CourseFileRef } from '../../src/core/shared/courseFiles.js';

export const aiAttachmentsRouter = Router();

interface IncomingFile {
  name: string;
  mime: string;
  base64: string;
}

interface ValidationResultSuccess {
  name: string;
  ok: true;
  text: string | null;
  reference?: CourseFileRef;
}

interface ValidationResultFailure {
  name: string;
  ok: false;
  reason: string;
  detail?: string;
}

type FileValidationResult = ValidationResultSuccess | ValidationResultFailure;

const decodeText = (bytes: Uint8Array): { ok: true; text: string } | { ok: false } => {
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    return { ok: true, text };
  } catch {
    return { ok: false };
  }
};

const processFile = (
  file: IncomingFile,
  acceptedList: { name: string; size: number }[],
  bytes: Uint8Array,
): FileValidationResult => {
  const candidate: AttachmentCandidate = {
    name: file.name,
    mime: file.mime || '',
    bytes,
  };

  const verdict: AttachmentVerdict = validateAttachmentBatch(acceptedList, candidate);
  if (!verdict.ok) {
    return { name: file.name, ok: false, reason: verdict.reason };
  }

  acceptedList.push({ name: file.name, size: bytes.length });
  if (/\.(pdf|pptx)$/i.test(file.name)) {
    return { name: file.name, ok: true, text: null };
  }

  const decoded = decodeText(bytes);
  if (!decoded.ok) {
    return { name: file.name, ok: false, reason: 'binary-content' };
  }

  return { name: file.name, ok: true, text: decoded.text };
};

async function requestValidationError(
  files: unknown,
  courseId: unknown,
  prisma: Request['prisma'],
): Promise<{ status: number; error: string } | null> {
  if (!Array.isArray(files)) return { status: 400, error: 'files array is required' };
  if (files.length > ATTACHMENT_POLICY.maxCount) {
    return { status: 400, error: `Exceeded maximum attachment count (${ATTACHMENT_POLICY.maxCount})` };
  }
  const validStructure = files.every(
    (f) => f && typeof f === 'object' && typeof f.name === 'string' && f.name.length <= 255 &&
    typeof f.base64 === 'string' && (f.mime === undefined || typeof f.mime === 'string')
  );
  if (!validStructure) return { status: 400, error: 'Invalid file payload structure' };
  if (courseId === undefined) return null;
  const course = typeof courseId === 'string'
    ? await prisma.course.findUnique({ where: { id: courseId }, select: { id: true } })
    : null;
  return course ? null : { status: 404, error: 'Course not found' };
}

async function validateIncomingFile(
  file: IncomingFile,
  courseId: unknown,
  acceptedList: { name: string; size: number }[],
  prisma: Request['prisma'],
): Promise<FileValidationResult> {
  let bytes: Buffer;
  try {
    bytes = decodeAttachmentBytes(file.base64, ATTACHMENT_POLICY.maxFileBytes);
  } catch (error) {
    return { name: file.name, ok: false, reason: 'binary-content', detail: (error as Error).message };
  }
  const result = processFile(file, acceptedList, bytes);
  if (!result.ok) return result;
  if (/\.pptx$/i.test(file.name)) {
    try {
      result.text = (await readAttachment(prisma, { name: file.name, bytes })).text;
    } catch (error) {
      return { name: file.name, ok: false, reason: 'binary-content', detail: (error as Error).message };
    }
  }
  if (typeof courseId === 'string') {
    const saved = await saveCourseFile(prisma, courseId, file.name, bytes);
    result.reference = { courseId, id: saved.id };
  }
  return result;
}

aiAttachmentsRouter.post('/ai/attachments/validate', route(async (req: Request, res: Response) => {
  const { files, courseId } = req.body as { files?: unknown; courseId?: unknown };
  const invalid = await requestValidationError(files, courseId, req.prisma);
  if (invalid) return res.status(invalid.status).json({ error: invalid.error });
  const acceptedList: { name: string; size: number }[] = [];
  const results: FileValidationResult[] = [];
  for (const file of files as IncomingFile[]) {
    results.push(await validateIncomingFile(file, courseId, acceptedList, req.prisma));
  }
  return res.json({ results });
}));
