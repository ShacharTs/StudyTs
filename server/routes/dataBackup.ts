/** Settings > Storage: Back up now (download) and Restore from backup (upload, applied at the next start). */
import fs from 'fs';
import path from 'path';
import { Router, type Request, type Response } from 'express';
import { route } from '../utils/routeHandler.js';
import { PACKAGE_ROOT } from '../runtime/appPaths.js';
import { scopedLog } from '../utils/log.js';
import {
  BackupError,
  backupFileName,
  backupStatus,
  cancelPendingRestore,
  stageRestore,
  writeDataBackup,
} from '../backup/dataBackupService.js';

const log = scopedLog('backup');
// A custom header makes a browser ask permission first, so a page on another site cannot stage a restore.
const CONFIRM_HEADER = 'x-studyts-restore';

const appVersion = () => JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8')).version as string;

function sendBackupError(res: Response, err: unknown): boolean {
  if (!(err instanceof BackupError)) return false;
  res.status(err.code === 'restore_unavailable' ? 409 : 400).json({ error: err.message, code: err.code });
  return true;
}

export const dataBackupRouter = Router();

dataBackupRouter.get('/data-backup/status', (_req, res) => void res.json(backupStatus()));

dataBackupRouter.get('/data-backup/export', route(async (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${backupFileName()}"`);
  try {
    await writeDataBackup(req.prisma, res, appVersion());
    log.info('Backup downloaded');
  } catch (err) {
    log.error('Backup failed', undefined, err);
    res.locals.errorLogged = true;
    if (!res.headersSent && sendBackupError(res, err)) return;
    if (!res.headersSent) throw err;
    res.destroy(err as Error);
  }
}));

dataBackupRouter.post('/data-backup/restore', route(async (req: Request, res: Response) => {
  if (req.header(CONFIRM_HEADER) !== 'confirm') return void res.status(400).json({ error: `Send the ${CONFIRM_HEADER} header` });
  try {
    const manifest = await stageRestore(req);
    log.info('Restore staged for the next start', { createdAt: manifest.createdAt, files: manifest.files, legacy: Boolean(manifest.legacy) });
    res.json({ staged: true, manifest });
  } catch (err) {
    if (sendBackupError(res, err)) return void log.warn('Restore refused', { reason: (err as BackupError).code });
    throw err;
  }
}));

dataBackupRouter.delete('/data-backup/restore', (_req, res) => {
  cancelPendingRestore();
  log.info('Staged restore cancelled');
  res.json({ cancelled: true });
});
