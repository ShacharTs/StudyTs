import { Router } from 'express';
import { readAttachment } from '../ai/readAttachment.js';
import { errorMessage } from '../../src/core/shared/valueHelpers.js';
import { route } from '../utils/routeHandler.js';
import { deleteCourseFile, listCourseFiles, readCourseFile } from '../ai/courseFiles.js';

export const courseFilesRouter = Router();
const base = '/courses/:courseId/files';

courseFilesRouter.get(base, route(async (req, res) => {
  res.set('Cache-Control', 'no-store').json({ files: await listCourseFiles(req.prisma, req.params.courseId) });
}));

courseFilesRouter.get(`${base}/:id`, route(async (req, res) => {
  const file = await readCourseFile(req.prisma, req.params.courseId, req.params.id);
  if (!file) return res.status(404).json({ error: 'Course file is no longer available' });
  res.set('Cache-Control', 'no-store').attachment(file.name).type('application/octet-stream');
  if ('location' in file) return res.sendFile(file.location);
  return res.send(Buffer.from(file.bytes));
}));

courseFilesRouter.get(`${base}/:id/text`, route(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  try {
    return res.json(await readAttachment(req.prisma, { courseId: req.params.courseId, fileId: req.params.id }));
  } catch (error) {
    return res.status(422).json({ error: errorMessage(error) });
  }
}));

courseFilesRouter.delete(`${base}/:id`, route(async (req, res) => {
  if (!await deleteCourseFile(req.prisma, req.params.courseId, req.params.id)) {
    return res.status(404).json({ error: 'Course file is no longer available' });
  }
  return res.sendStatus(204);
}));
