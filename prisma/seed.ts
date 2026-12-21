// Seed runner: mirrors data/ into SQLite (logic in courseImport.ts). The whole pass runs in one transaction
// (seedAtomically) so a failure partway rolls back every write.

import type { PrismaClient } from '@prisma/client';
import path from 'node:path';
import { pathToFileURL } from 'url';
import databaseLease from './databaseLease.cjs';
import { PACKAGE_ROOT } from '../server/runtime/appPaths';
import { createPrisma } from '../server/db/createPrisma';
import { runSeed } from './courseImport';

export { runSeed };

// Runs the full seed in one transaction.
export async function seedAtomically(client: PrismaClient): Promise<void> {
  await client.$transaction((tx) => runSeed(tx), { timeout: 30_000 });
}

async function main(): Promise<void> {
  const file = databaseLease.databaseFile(process.env.DATABASE_URL, path.join(PACKAGE_ROOT, 'prisma'));
  const lease = databaseLease.acquireDatabaseLease(file, 'maintenance');
  const client = createPrisma({}, `file:${file.replaceAll('\\', '/')}`);
  try {
    await seedAtomically(client);
  } finally {
    try {
      await client.$disconnect();
    } finally {
      lease.release();
    }
  }
}

const isMainModule = Boolean(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMainModule) {
  main().catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  });
}
