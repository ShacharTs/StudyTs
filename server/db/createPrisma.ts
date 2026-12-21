import path from 'path';
import { PrismaClient } from '@prisma/client';
import { PrismaLibSql } from '@prisma/adapter-libsql';
import databaseUrl from '../../prisma/databaseUrl.cjs';
import { PACKAGE_ROOT } from '../runtime/appPaths.js';

type Options = NonNullable<ConstructorParameters<typeof PrismaClient>[0]>;
type LibSqlClient = ReturnType<PrismaLibSql['createClient']>;
type SqlArgs = Parameters<LibSqlClient['execute']>[1];

const BUSY_TIMEOUT_MS = 5000;

class StudyTsSqlite extends PrismaLibSql {
  override createClient(config: Parameters<PrismaLibSql['createClient']>[0]): LibSqlClient {
    const client = super.createClient({ ...config, timeout: BUSY_TIMEOUT_MS });
    if (client.protocol !== 'file') return client;
    const execute = client.execute.bind(client);
    const executeMultiple = client.executeMultiple.bind(client);
    const transaction = client.transaction.bind(client);

    async function configureConnection(): Promise<void> {
      await execute(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS};`);
      await execute('PRAGMA journal_mode = WAL;');
      await execute('PRAGMA synchronous = NORMAL;');
    }

    let ready: Promise<void> | undefined;
    function ensureConfigured(): Promise<void> {
      ready ??= configureConnection().catch((err) => {
        ready = undefined;
        throw err;
      });
      return ready;
    }

    client.execute = async (statement: string | { sql: string; args?: SqlArgs }, args?: SqlArgs) => {
      await ensureConfigured();
      return typeof statement === 'string' ? execute(statement, args) : execute(statement);
    };
    client.executeMultiple = async (sql) => {
      await ensureConfigured();
      return executeMultiple(sql);
    };
    client.transaction = async (mode?: Parameters<LibSqlClient['batch']>[1]) => {
      await ensureConfigured();
      const tx = await transaction(mode);
      // libSQL gives the transaction the current connection and opens a fresh one on its next use.
      ready = undefined;
      return tx;
    };

    return client;
  }
}

// Prisma 7 talks to SQLite through a driver adapter (libSQL: prebuilt N-API binary, no Electron rebuild).
export function createPrisma(options: Omit<Options, 'adapter'> = {}, url: string | undefined = process.env.DATABASE_URL): PrismaClient {
  const adapter = new StudyTsSqlite({ url: databaseUrl.resolveDatabaseUrl(url, path.join(PACKAGE_ROOT, 'prisma')) });
  return new PrismaClient({ ...options, adapter } as Options);
}
