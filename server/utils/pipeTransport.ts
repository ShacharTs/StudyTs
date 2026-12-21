import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';

// Installed desktop app: the server listens on a private pipe / Unix socket instead of a TCP port.
// The app passes the pipe path and a per-launch token in env; every request must carry the token.

export const TOKEN_HEADER = 'x-studyts-token';

export function pipePath(env: NodeJS.ProcessEnv = process.env): string | undefined {
  return env.STUDYTS_LISTEN_PIPE || undefined;
}

function expectedToken(env: NodeJS.ProcessEnv): string {
  return env.STUDYTS_PIPE_TOKEN ?? '';
}

export function tokenMatches(header: string | string[] | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  const expected = expectedToken(env);
  if (!expected || typeof header !== 'string') return false;
  const a = crypto.createHash('sha256').update(header).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

// Only in pipe mode: rejects any request without the token, and marks the rest as already local.
export function requirePipeToken(env: NodeJS.ProcessEnv = process.env) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!tokenMatches(req.headers[TOKEN_HEADER], env)) {
      res.status(401).json({ error: 'Missing or wrong transport token' });
      return;
    }
    res.locals.pipeAuthenticated = true;
    next();
  };
}
