import { Router, Request, Response } from 'express';
import express from 'express';
import fs from 'fs/promises';
import path from 'path';
import { route } from '../utils/routeHandler.js';
import {
  assertValidExtension,
  assertValidMagicBytes,
  sanitizeUploadFilename,
  safeDocumentName,
  isDocumentExtension,
  InvalidUploadError,
  InvalidSlugError,
  validateSlug,
} from '../../vite-plugins/uploadValidation.js';
import { courseAssetsDir } from '../utils/assetPaths.js';

// Uploaded files live under data/<courseId>/assets/<topicId>/<generatedName> (inside the course folder, so exporting the
// course takes them along), and are served at the
// /assets/<courseId>/<topicId>/<name> URL shape already used by existing scene data (e.g.
// data/studyts-vision/.../scene.json's video `src`). Served back by server/index.ts's
// `express.static('/assets', ...)`. This route was dropped during the Vite-plugin→Express
// migration — the client (canvasHistoryApi.ts's uploadAsset) has been posting to it the whole
// time; only the mount was missing. Reuses vite-plugins/uploadValidation.ts's slug/extension/
// magic-byte checks rather than re-implementing them.
export const assetUploadRouter = Router();

// Lesson recordings (Zoom, screen captures) are far larger than documents.
const MAX_UPLOAD_BYTES = 300 * 1024 * 1024;

const uploadRawParser = express.raw({
  type: ['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm', 'application/pdf', 'application/octet-stream',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ],
  limit: MAX_UPLOAD_BYTES,
});

// The client percent-encodes the name because HTTP headers are Latin-1 only.
function decodeFilenameHeader(encoded: string): string {
  try {
    return decodeURIComponent(encoded);
  } catch {
    throw new InvalidUploadError('x-upload-filename is not valid percent-encoding');
  }
}

// Validates the file's name, type and bytes, then writes it under the topic's assets folder. Returns the stored name.
async function storeAsset(courseId: string, topicId: string, originalFilename: string, body: Buffer): Promise<string> {
  const extension = assertValidExtension(originalFilename);
  assertValidMagicBytes(body, extension);
  const generatedName = isDocumentExtension(extension)
    ? safeDocumentName(decodeFilenameHeader(originalFilename))
    : sanitizeUploadFilename(originalFilename);
  validateSlug(topicId);
  const destPath = path.join(courseAssetsDir(courseId), topicId, generatedName);

  await fs.mkdir(path.dirname(destPath), { recursive: true });
  await fs.writeFile(destPath, body);
  return generatedName;
}

async function handleUploadAsset(req: Request, res: Response): Promise<void> {
  const courseId = req.header('x-upload-course');
  const topicId = req.header('x-upload-topic');
  const originalFilename = req.header('x-upload-filename');

  if (!courseId || !topicId || !originalFilename) {
    return void res.status(400).json({ error: 'x-upload-course, x-upload-topic, and x-upload-filename headers are required' });
  }
  if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
    return void res.status(400).json({ error: 'Request body must be the raw file bytes' });
  }

  try {
    const generatedName = await storeAsset(courseId, topicId, originalFilename, req.body);
    res.json({ path: `/assets/${courseId}/${topicId}/${generatedName}` });
  } catch (err) {
    if (err instanceof InvalidSlugError || err instanceof InvalidUploadError) {
      return void res.status(400).json({ error: err.message });
    }
    throw err;
  }
}

assetUploadRouter.post('/canvas-editor/upload', uploadRawParser, route(handleUploadAsset));
