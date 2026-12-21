import fs from 'node:fs/promises';
import path from 'node:path';
import type { PrismaClient } from '@prisma/client';
import { ATTACHMENT_POLICY } from '../../src/core/shared/attachmentPolicy.js';
import { ATTACHMENT_DRAFT_RULE, ATTACHMENT_READ_FAILED } from '../../src/core/shared/attachmentReading.js';
import { errorMessage } from '../../src/core/shared/valueHelpers.js';
import { readPdfPages } from '../exams/examPdfPages.js';
import { readCourseFile } from './courseFiles.js';
import { extractPptxText } from './pptxText.js';

const MAX_SOURCE_BYTES = 25 * 1024 * 1024;
const MAX_TEXT_CHARS = 120_000;

export function decodeAttachmentBytes(base64: string, limit = MAX_SOURCE_BYTES): Buffer {
  if (base64.length > Math.ceil(limit / 3) * 4) throw new Error('Attachment payload exceeds the byte limit');
  const bytes = Buffer.from(base64, 'base64');
  if (bytes.length > limit || !bytes.length || bytes.toString('base64') !== base64) throw new Error('Attachment payload must contain valid base64 bytes');
  return bytes;
}

async function readLocalFile(file: string): Promise<Buffer> {
  const handle = await fs.open(file, 'r');
  try {
    const stat = await handle.stat();
    const { size } = stat;
    if (!stat.isFile() || size === 0 || size > MAX_SOURCE_BYTES) throw new Error('Expected a readable file of at most 25 MB');
    const bytes = Buffer.alloc(size);
    const { bytesRead } = await handle.read(bytes, 0, size, 0);
    if (bytesRead !== size || (await handle.stat()).size !== size) throw new Error('Attachment changed while being read');
    return bytes;
  } finally {
    await handle.close();
  }
}

async function extractText(name: string, bytes: Uint8Array): Promise<string> {
  const lower = name.toLowerCase();
  if (lower.endsWith('.pptx')) return extractPptxText(bytes);
  if (lower.endsWith('.pdf')) {
    const pages = await readPdfPages(Buffer.from(bytes));
    if (!pages.some((page) => page.trim())) throw new Error('PDF has no extractable text. Run OCR and reattach a searchable PDF or the needed pages with verified text');
    return pages.map((page, index) => `## Page ${index + 1}\n${page}`).join('\n\n');
  }
  if (!ATTACHMENT_POLICY.allowedExtensions.some((ext) => lower.endsWith(ext)) && !lower.endsWith('.csv')) {
    throw new Error('No AI text extractor is available for this file type');
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

type Args = Record<string, unknown>;

function isValidCourseId(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0 && !v.includes('/');
}

async function readCourseFileSource(prisma: PrismaClient, courseId: unknown, fileId: unknown) {
  if (typeof fileId !== 'string' || !fileId || !isValidCourseId(courseId)) return null;
  const file = await readCourseFile(prisma, courseId, fileId);
  if (!file) throw new Error('File ID does not resolve to a readable course file');
  return { name: file.name, bytes: 'location' in file ? await readLocalFile(file.location) : file.bytes };
}

async function readLocalPathSource(filePath: unknown, allowLocalPath: boolean) {
  if (!allowLocalPath || typeof filePath !== 'string' || !path.isAbsolute(filePath)) return null;
  return { name: path.basename(filePath), bytes: await readLocalFile(filePath) };
}

function isInlineBytes(bytes: unknown): bytes is Uint8Array {
  return bytes instanceof Uint8Array && bytes.byteLength > 0 && bytes.byteLength <= MAX_SOURCE_BYTES;
}

function readInlineSource(name: unknown, base64: unknown, bytes: unknown) {
  if (typeof name !== 'string' || !name.trim()) return null;
  if (typeof base64 === 'string') return { name, bytes: decodeAttachmentBytes(base64) };
  if (isInlineBytes(bytes)) return { name, bytes };
  return null;
}

async function fileSource(prisma: PrismaClient, args: Args, allowLocalPath: boolean) {
  const { courseId, fileId, filePath, name, base64, bytes } = args;
  const sourceCount = [fileId, filePath, base64, bytes].filter((v) => v !== undefined).length;
  if (sourceCount !== 1) {
    throw new Error('Supply exactly one source: courseId with fileId, an absolute local filePath, or name with base64 bytes');
  }
  const resolved = (await readCourseFileSource(prisma, courseId, fileId))
    ?? (await readLocalPathSource(filePath, allowLocalPath))
    ?? readInlineSource(name, base64, bytes);
  if (resolved) return resolved;
  throw new Error('Attachment source is invalid or unavailable to this connection');
}

export async function readAttachment(prisma: PrismaClient, args: Args, allowLocalPath = false) {
  try {
    const { name, bytes } = await fileSource(prisma, args, allowLocalPath);
    const text = await extractText(name, bytes);
    if (!text.trim()) throw new Error('No extractable text was found');
    if (text.length > MAX_TEXT_CHARS) throw new Error('Extracted text exceeds the limit. Reattach only the needed pages');
    return { verified: true, name, text };
  } catch (error) {
    throw attachmentReadError(error);
  }
}

export function attachmentReadError(error: unknown): Error {
  const detail = errorMessage(error).trim().replace(/[.]+$/, '');
  return new Error(`${ATTACHMENT_READ_FAILED}: ${detail}. Stop this attachment-based request. Retry with a readable export or the needed pages. ${ATTACHMENT_DRAFT_RULE}`, { cause: error });
}
