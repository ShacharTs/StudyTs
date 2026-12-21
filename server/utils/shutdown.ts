import type { Server } from 'http';
import type { PrismaClient } from '@prisma/client';
import { log } from './log.js';
import { abortAllInFlight } from '../routes/aiChatProxy.js';
import { mcpLinker } from '../mcp/linker.js';
import { closeContentChangeStreams } from './contentChangeStream.js';
import { runStep } from './shutdownProgress.js';
import { stopLaunchProbes } from '../mcp/probeLaunch.js';
import { stopClientCommands } from '../mcp/connectClients.js';
import { waitForStdioShutdowns } from '../mcp/stdioShutdown.js';

/**
 * Gracefully shuts down the HTTP server and disconnects Prisma client.
 */
export async function gracefulShutdown(
  server?: Server | null,
  prisma?: PrismaClient | null,
  timeoutMs = 5000,
  drainDatabaseWork?: () => Promise<void>,
): Promise<void> {
  log.info('Initiating graceful shutdown');

  await runStep('saving', () => log.flush());

  await runStep('assistant', async () => {
    try {
      abortAllInFlight();
    } catch (err: unknown) {
      log.error('Error aborting in-flight AI requests', undefined, err);
    }
    const childrenStopped = mcpLinker.shutdownAll();
    stopLaunchProbes();
    stopClientCommands();
    closeContentChangeStreams();
    await Promise.all([childrenStopped, waitForStdioShutdowns()]);
  });

  await runStep('server', () => closeServer(server, timeoutMs));

  await runStep('database', async () => {
    if (!prisma) return;
    try {
      await drainDatabaseWork?.();
      await prisma.$disconnect();
    } catch (err: unknown) {
      log.error('Error disconnecting Prisma', undefined, err);
    }
  });

  log.info('Graceful shutdown completed');
}

// Stops accepting requests and drops the open keep-alive connections: waiting for a browser to close its own
// would hold the shutdown for the full timeout.
function closeServer(server: Server | null | undefined, timeoutMs: number): Promise<void> {
  if (!server) return Promise.resolve();
  const closed = new Promise<void>((resolve) => {
    server.close((err) => {
      if (err) log.error('Error closing HTTP server', undefined, err);
      resolve();
    });
  });
  server.closeIdleConnections();
  let deadline: NodeJS.Timeout;
  const timeout = new Promise<void>((resolve) => {
    deadline = setTimeout(() => {
      server.closeAllConnections();
      resolve();
    }, timeoutMs);
  });
  return Promise.race([closed, timeout]).finally(() => clearTimeout(deadline));
}
