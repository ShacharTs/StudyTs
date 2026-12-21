/** HTTP surface for the course backup. The file is sent back as raw bytes, since pictures make it larger than the
 * server's JSON limit. */
import express, { Router, type Request, type Response } from 'express';
import { route } from '../utils/routeHandler.js';
import { buildBackup, previewRestore, restoreBackup } from '../exams/courseBackup.js';
import { courseIdOf, sendError } from './examBankSupport.js';

const MAX_BACKUP_BYTES = 200 * 1024 * 1024;
const rawFile = express.raw({ type: 'application/octet-stream', limit: MAX_BACKUP_BYTES });

function parsedFile(body: unknown): unknown {
  if (!Buffer.isBuffer(body)) throw new Error('Invalid backup: no file was sent');
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw new Error('Invalid backup: the file is not valid JSON');
  }
}

// One shape for the three handlers: the course comes from the query, and every failure is mapped the same way.
function forCourse(handle: (courseId: string, req: Request) => Promise<unknown>) {
  return route(async (req: Request, res: Response) => {
    const courseId = courseIdOf(req);
    if (!courseId) return void res.status(400).json({ error: 'courseId is required' });
    try {
      res.json(await handle(courseId, req));
    } catch (error) {
      sendError(res, error);
    }
  });
}

// Must be mounted before the bank routes, which would read "export" as a bank slug.
export function createExamBackupRouter(base: string): Router {
  const router = Router();
  router.get(`${base}/export`, forCourse((courseId) => buildBackup(courseId)));
  router.post(`${base}/restore/preview`, rawFile, forCourse(async (courseId, req) => ({ banks: await previewRestore(courseId, parsedFile(req.body)) })));
  router.post(`${base}/restore`, rawFile, forCourse((courseId, req) => {
    const replace = typeof req.query.replace === 'string' ? req.query.replace.split(',').filter(Boolean) : [];
    return restoreBackup(courseId, parsedFile(req.body), replace);
  }));
  return router;
}
