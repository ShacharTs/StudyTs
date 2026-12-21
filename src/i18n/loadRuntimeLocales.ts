// Fetches and registers runtime locale packs on client boot.

import { LOCALE_FETCH_TIMEOUT_MS } from '../core/shared/localePackLimits.js';
import { validateLocalePack, PackCoverage } from './localePack.js';
import { getTranslationLeaves, TranslationLeaf } from './translationKeys.js';
import { applyLocalePack } from './applyLocalePack.js';

interface LocaleSummary {
  code: string;
  nativeName: string;
  englishName: string;
  dir: 'ltr' | 'rtl';
  flag: string;
  translated: number;
  total: number;
}

async function fetchSinglePack(
  code: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal | undefined,
  knownKeys: ReadonlySet<string>,
  leaves: Map<string, TranslationLeaf>
): Promise<PackCoverage | null> {
  try {
    const packRes = await fetchImpl(`/api/locales/${encodeURIComponent(code)}`, { signal });
    if (!packRes.ok) return null;

    const rawPack = await packRes.json();
    const { pack } = validateLocalePack(rawPack, knownKeys);
    return pack ? applyLocalePack(pack, leaves) : null;
  } catch {
    return null;
  }
}

// Aborts the whole locale fetch after timeoutMs where AbortController exists; `clear` stops the timer.
function startFetchTimeout(timeoutMs: number): { signal: AbortSignal | undefined; clear: () => void } {
  if (typeof AbortController === 'undefined') return { signal: undefined, clear: () => {} };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return { signal: controller.signal, clear: () => clearTimeout(timer) };
}

async function fetchSummaries(fetchImpl: typeof fetch, signal: AbortSignal | undefined): Promise<LocaleSummary[]> {
  const listRes = await fetchImpl('/api/locales', { signal });
  if (!listRes.ok) return [];
  const summaries: unknown = await listRes.json();
  return Array.isArray(summaries) ? (summaries as LocaleSummary[]) : [];
}

async function fetchAllCoverages(summaries: LocaleSummary[], fetchImpl: typeof fetch, signal: AbortSignal | undefined): Promise<PackCoverage[]> {
  const leaves = getTranslationLeaves();
  const knownKeys = new Set(leaves.keys());
  const coverages: PackCoverage[] = [];
  for (const summary of summaries) {
    const cov = await fetchSinglePack(summary.code, fetchImpl, signal, knownKeys, leaves);
    if (cov) coverages.push(cov);
  }
  return coverages;
}

export async function loadRuntimeLocales(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = LOCALE_FETCH_TIMEOUT_MS
): Promise<PackCoverage[]> {
  const timeout = startFetchTimeout(timeoutMs);
  try {
    const summaries = await fetchSummaries(fetchImpl, timeout.signal);
    if (summaries.length === 0) return [];
    return await fetchAllCoverages(summaries, fetchImpl, timeout.signal);
  } catch {
    return [];
  } finally {
    timeout.clear();
  }
}
