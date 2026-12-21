export function databaseFile(url?: string, schemaDir?: string): string;

export function acquireDatabaseLease(file: string, role: 'owner' | 'maintenance' | 'mcp'): {
  marker: string;
  release(): void;
};

export function findDatabaseOwner(file: string): { pid: number; marker: string } | undefined;
