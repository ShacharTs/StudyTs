import { existsSync } from 'fs';
import { defineConfig } from 'prisma/config';
import { resolveDatabaseUrl } from './prisma/databaseUrl.cjs';

// Prisma 7 no longer reads .env or the datasource url in the schema, so the CLI gets it here.
if (!process.env.DATABASE_URL && existsSync('.env')) process.loadEnvFile('.env');

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations', seed: 'tsx prisma/seed.ts' },
  datasource: { url: resolveDatabaseUrl(process.env.DATABASE_URL) },
});
