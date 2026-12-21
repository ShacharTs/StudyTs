/** The app's Shut down button. Mounted by the server entry, which owns the process and knows how to stop it. */
import { Router } from 'express';
import { shutdownStatus } from '../utils/shutdownProgress.js';

const CONFIRM_HEADER = 'x-studyts-shutdown';

export function createShutdownRouter(stop: () => void): Router {
  const router = Router();
  router.post('/system/shutdown', (req, res) => {
    // A custom header makes a browser ask permission first, so a plain form on another page cannot stop the app.
    if (req.header(CONFIRM_HEADER) !== 'confirm') return void res.status(400).json({ error: `Send the ${CONFIRM_HEADER} header` });
    // The desktop app quits itself; if only its server stopped, it would report a crash.
    if (process.env.STUDYTS_DESKTOP) return void res.status(409).json({ error: 'Quit from the desktop app' });
    // The reply goes out before the server closes, so the page can say that it stopped.
    res.on('finish', stop);
    res.json({ stopping: true });
  });
  // The page polls this while StudyTs closes, so it can show each step; it stops answering when the server is gone.
  router.get('/system/shutdown-status', (_req, res) => void res.json(shutdownStatus()));
  return router;
}
