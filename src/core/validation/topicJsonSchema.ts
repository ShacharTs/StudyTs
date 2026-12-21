import { type LocalizedValue, isLocalizedValue } from '../../i18n/localizedValue';
import { CanvasScene } from '../types/canvasScene';
import { isRecord } from '../shared/valueHelpers';

interface CatalogWeekTopicJson {
  id: string;
  title: LocalizedValue;
  description: LocalizedValue;
}

interface CatalogWeekJson {
  title: LocalizedValue;
  lectures: CatalogWeekTopicJson[];
  practice: CatalogWeekTopicJson[];
}

type CourseCatalogJson = Record<string, CatalogWeekJson>;

export function validateCatalogJson(raw: unknown): { valid: boolean; error?: string; catalog?: CourseCatalogJson } {
  if (!isRecord(raw)) return { valid: false, error: 'Catalog must be an object keyed by weekKey' };

  for (const [weekKey, week] of Object.entries(raw)) {
    if (!isRecord(week)) return { valid: false, error: `Week "${weekKey}" is not an object` };
    if (!isLocalizedValue(week.title)) return { valid: false, error: `Week "${weekKey}" has invalid title` };
    if (!Array.isArray(week.lectures) || !Array.isArray(week.practice)) {
      return { valid: false, error: `Week "${weekKey}" missing lectures or practice array` };
    }
  }

  return { valid: true, catalog: raw as CourseCatalogJson };
}

export function validateSceneJson(raw: unknown): { valid: boolean; error?: string; scene?: CanvasScene } {
  if (!isRecord(raw)) return { valid: false, error: 'Scene must be an object' };
  if (typeof raw.id !== 'string') return { valid: false, error: 'Scene missing string id' };
  if (!Array.isArray(raw.blocks)) return { valid: false, error: 'Scene missing blocks array' };

  if ('backgroundPattern' in raw && raw.backgroundPattern !== undefined) {
    const validPatterns = ['dots', 'grid', 'isometric', 'blueprint', 'mesh', 'blank'];
    if (typeof raw.backgroundPattern !== 'string' || !validPatterns.includes(raw.backgroundPattern)) {
      return { valid: false, error: `Invalid background pattern: ${raw.backgroundPattern}` };
    }
  }

  if ('pages' in raw && raw.pages !== undefined) {
    if (!Array.isArray(raw.pages)) return { valid: false, error: 'Scene pages must be an array' };
    for (let i = 0; i < raw.pages.length; i++) {
      const page = raw.pages[i];
      if (!isRecord(page)) return { valid: false, error: `Page ${i} must be an object` };
      if (page.body !== undefined) {
        if (!isRecord(page.body) || page.body.type !== 'doc') {
          return { valid: false, error: `Page ${i} body must be a TipTap doc object ({ type: "doc", ... })` };
        }
      }
    }
  }

  return { valid: true, scene: raw as unknown as CanvasScene };
}
