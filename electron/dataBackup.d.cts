export interface DataBackupManifest {
  app: 'StudyTs';
  kind: string;
  formatVersion: number;
  appVersion: string;
  createdAt: string;
  contents?: string;
  files: number;
  bytes: number;
  /** Set on a staged restore of a backup made before backups had a manifest (the whole data folder). */
  legacy?: boolean;
}

export const BACKUP_MANIFEST: string;
export const BACKUP_KIND: string;
export const BACKUP_FORMAT_VERSION: number;
export const BACKUP_ENTRIES: readonly string[];
export const RESTORE_DIR: string;
export const PENDING_DIR: string;
export const READY_FILE: string;
export const ZIP_LIMIT: number;
export interface BackupFile { full: string; rel: string; size: number }
export function listBackupFiles(root: string): BackupFile[];
export function writeBackupZip(
  files: BackupFile[],
  out: NodeJS.WritableStream & { writableNeedDrain?: boolean },
  manifest: DataBackupManifest,
  // fflate is passed in (the uninstaller loads it from the unpacked app); typed loosely across its CJS/ESM builds.
  options: { fflate: unknown; onFile?: (file: BackupFile) => void },
): Promise<void>;
export function backupManifest(input: { appVersion: string; createdAt?: Date; files?: number; bytes?: number }): DataBackupManifest;
export function isBackupPath(rel: string): boolean;
export function restorePaths(home: string): { root: string; pending: string; ready: string };
export function readPendingRestore(home: string): DataBackupManifest | null;
export function listSafetyCopies(home: string): string[];
export function applyPendingRestore(
  home: string,
  options?: { log?: (line: string) => void; now?: Date },
): { applied: boolean; error?: string; safetyCopy?: string; manifest?: DataBackupManifest };
