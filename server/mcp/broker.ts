import { randomBytes, timingSafeEqual } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import express from 'express';
import type { PrismaClient } from '@prisma/client';
import { errorMessage } from '../../src/core/shared/valueHelpers.js';
import type { StudyTsToolHandler } from './servers/studyTsHandlers.js';

export async function startMcpBroker(marker: string, prisma: PrismaClient) {
  const token = randomBytes(32).toString('hex');
  const app = express();
  const pending = new Set<Promise<void>>();
  let handlers: Promise<Record<string, StudyTsToolHandler>> | undefined;
  let closing = false;

  app.use((req, res, next) => {
    const supplied = Buffer.from(req.get('Authorization') ?? '');
    const expected = Buffer.from(`Bearer ${token}`);
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
      res.sendStatus(401);
      return;
    }
    next();
  });
  app.post('/tool', express.json({ limit: '10mb' }), (req, res) => {
    if (closing) {
      res.sendStatus(503);
      return;
    }
    const { name, args = {} } = req.body ?? {};
    if (typeof name !== 'string' || !args || typeof args !== 'object' || Array.isArray(args)) {
      res.status(400).json({ error: 'Invalid MCP tool request.' });
      return;
    }
    handlers ??= import('./servers/studyTsHandlers.js').then(({ createStudyTsHandlers }) => createStudyTsHandlers(prisma, undefined, true));
    const call = handlers.then(async (tools) => {
      if (!Object.hasOwn(tools, name)) throw new Error(`Unknown tool '${name}'`);
      const output = await tools[name](args);
      res.end(JSON.stringify({ output }, (_key, value) => typeof value === 'bigint' ? Number(value) : value));
    }).catch((err: unknown) => {
      res.status(400).json({ error: errorMessage(err) });
    });
    pending.add(call);
    void call.finally(() => pending.delete(call));
  });

  const server = await new Promise<Server>((resolve, reject) => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
    listener.once('error', reject);
  });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not start the StudyTs MCP broker.');
  try {
    writeFileSync(marker, JSON.stringify({ port: address.port, token }), { flag: 'r+' });
  } catch (err) {
    server.close();
    throw err;
  }

  return async () => {
    closing = true;
    const closed = new Promise<void>((resolve) => server.close(() => resolve()));
    await Promise.allSettled([...pending]);
    server.closeAllConnections();
    await closed;
  };
}
