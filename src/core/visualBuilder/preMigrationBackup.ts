import type { VisualSpec } from '../types/visualSpec';
import { STORAGE_KEYS } from '../shared/storageKeys';
import { readJsonPref, removePref, writeJsonPref } from '../shared/prefs';

// One slot per spec id: the copy only has to outlive the migration until the user's next successful save.
export function preMigrationBackupKey(specId: string): string {
  return `${STORAGE_KEYS.preMigrationBackupPrefix}${specId}`;
}

export function writePreMigrationBackup(spec: VisualSpec): void {
  writeJsonPref(preMigrationBackupKey(spec.id), spec);
}

export function readPreMigrationBackup(specId: string): VisualSpec | null {
  return readJsonPref<VisualSpec | null>(preMigrationBackupKey(specId), null);
}

export function clearPreMigrationBackup(specId: string): void {
  removePref(preMigrationBackupKey(specId));
}
