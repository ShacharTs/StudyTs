import { useEffect, useState } from 'react';
import { listBanks, type ExamBankListEntry } from '../../examStudio/shared/examStudioApi';

// The course and its unchecked count, or null when the entry adds nothing.
function uncheckedOf(entry: ExamBankListEntry): [string, number] | null {
  if (!('source' in entry)) return null;
  const courseId = entry.source.courseId;
  const count = entry.uncheckedAiCount ?? 0;
  return courseId && count > 0 ? [courseId, count] : null;
}

// Pure. AI-solved answers not checked yet, summed per course. Zero and unknown counts are left out so nothing shows when nothing needs a look.
export function uncheckedAiByCourse(entries: ExamBankListEntry[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const entry of entries) {
    const found = uncheckedOf(entry);
    if (!found) continue;
    const [courseId, count] = found;
    counts[courseId] = (counts[courseId] ?? 0) + count;
  }
  return counts;
}

const CACHE_MS = 10_000;
let cached: { at: number; promise: Promise<Record<string, number>> } | null = null;

// Every lobby card asks for this, and listing banks reads each bank file, so concurrent and near-simultaneous asks share one request.
function loadUncheckedAiByCourse(now: number = Date.now()): Promise<Record<string, number>> {
  if (cached && now - cached.at < CACHE_MS) return cached.promise;
  const promise = listBanks().then(uncheckedAiByCourse);
  cached = { at: now, promise };
  // A failed load must not be remembered, or the hint would stay hidden until the cache expires.
  promise.catch(() => {
    if (cached?.promise === promise) cached = null;
  });
  return promise;
}

export function resetUncheckedAiCache(): void {
  cached = null;
}

/** The lobby uses this; other pages never call it, so they make no extra request. */
export function useUncheckedAiByCourse(): Record<string, number> {
  const [counts, setCounts] = useState<Record<string, number>>({});
  useEffect(() => {
    let cancelled = false;
    loadUncheckedAiByCourse().then(
      (loaded) => {
        if (!cancelled) setCounts(loaded);
      },
      () => {
        // A failed check only hides a hint; the lobby must still open.
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);
  return counts;
}
