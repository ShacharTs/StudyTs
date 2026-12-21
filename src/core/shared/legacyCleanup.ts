import { removePref } from '@core/shared/prefs';
import { STORAGE_KEYS } from './storageKeys';

// ponytail: one-time cleanup, delete after two releases
export function removeLegacyDesignKey(): void {
  removePref(STORAGE_KEYS.legacyDesignVersion);
}
