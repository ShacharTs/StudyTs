/**
 * In-memory and distributed caching bridge for course catalog and registry queries.
 */

import type { Course } from '@prisma/client';
import { cacheService } from '../cache/cacheService.js';

type CourseCard = Pick<Course, 'id' | 'code' | 'title' | 'subtitle' | 'description' | 'icon' | 'color' | 'accent' | 'badge'>;

// The course card fields, in one order: course.json on disk and the registry payload both use it.
export function courseCardFields(course: CourseCard): CourseCard {
  const { id, code, title, subtitle, description, icon, color, accent, badge } = course;
  return { id, code, title, subtitle, description, icon, color, accent, badge };
}

let localMemoryCache: Record<string, unknown> | null = null;
let cacheTimestamp = 0;
let generation = 0;
const CACHE_TTL_MS = 60_000;

/** Snapshot before a slow DB read; pass it to setCachedRegistry so a write that raced an invalidation is dropped. */
export function registryGeneration(): number {
  return generation;
}

export function getCachedRegistry(): Record<string, unknown> | null {
  if (localMemoryCache && Date.now() - cacheTimestamp < CACHE_TTL_MS) {
    return localMemoryCache;
  }
  return null;
}

export function setCachedRegistry(data: Record<string, unknown>, readGeneration?: number): void {
  if (readGeneration !== undefined && readGeneration !== generation) return;
  localMemoryCache = data;
  cacheTimestamp = Date.now();
  cacheService.set('course_registry_raw', data, 120).catch(() => {});
}

export function invalidateRegistryCache(): Promise<void> {
  generation++;
  localMemoryCache = null;
  cacheTimestamp = 0;
  return cacheService.clear().catch(() => {});
}
