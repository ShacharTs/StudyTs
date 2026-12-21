/** The bank list, the generated-exam list and a by-slug cache of every readable bank, so the explorer can span all banks. */
import { useCallback, useMemo, useRef, useState } from 'react';
import type { ExamBank } from '@core/shared/examBank';
import {
  getBank,
  listBanks,
  listGeneratedExams,
  type ExamBankListEntry,
  type ExamBankListItem,
  type GeneratedExamSummary,
} from './shared/examStudioApi';

export interface LoadedBank {
  slug: string;
  bank: ExamBank;
}

export interface BankCache {
  // Scoped to the course when one is given.
  banks: ExamBankListEntry[];
  // Readable banks in list order. Empty until each bank's first fetch finishes.
  loadedBanks: LoadedBank[];
  generated: GeneratedExamSummary[];
  // Fetches both lists and every bank missing from the cache. Throws on failure; the caller reports it.
  refreshLists: () => Promise<void>;
  // Drops the given banks (every bank when no argument) so the next refreshLists fetches them again.
  evict: (slugs?: Iterable<string>) => void;
  reloadBank: (slug: string) => Promise<void>;
}

function isReadable(entry: ExamBankListEntry): entry is ExamBankListItem {
  return 'source' in entry;
}

export function useBankCache(courseId: string | undefined): BankCache {
  const [banks, setBanks] = useState<ExamBankListEntry[]>([]);
  // The cache is a ref so an async refresh reads the current entries; the version counter makes React re-render when it changes.
  const bankCache = useRef(new Map<string, ExamBank>());
  const [cacheVersion, setCacheVersion] = useState(0);
  const [generated, setGenerated] = useState<GeneratedExamSummary[]>([]);

  // Only banks missing from the cache are fetched, so each bank costs one request until something changes it.
  const refreshLists = useCallback(async (): Promise<void> => {
    const [bankList, generatedList] = await Promise.all([listBanks(), listGeneratedExams()]);
    const readableSlugs = bankList.filter(isReadable).map((entry) => entry.slug);
    const missing = readableSlugs.filter((slug) => !bankCache.current.has(slug));
    // Fetch before committing the list: a new list with an evicted bank would unmount that bank's cards and lose their open state.
    await Promise.all(
      missing.map(async (slug) => {
        bankCache.current.set(slug, await getBank(slug));
      }),
    );
    // A deleted or newly unreadable bank must leave the cache, or the explorer keeps showing its questions.
    for (const slug of [...bankCache.current.keys()]) {
      if (!readableSlugs.includes(slug)) bankCache.current.delete(slug);
    }
    setBanks(bankList);
    setGenerated(generatedList);
    setCacheVersion((version) => version + 1);
  }, []);

  const evict = useCallback((slugs?: Iterable<string>): void => {
    for (const slug of slugs ?? [...bankCache.current.keys()]) bankCache.current.delete(slug);
  }, []);

  // Evicting one bank makes the next refresh fetch only that bank; every other bank stays cached.
  const reloadBank = useCallback(async (slug: string): Promise<void> => {
    bankCache.current.delete(slug);
    await refreshLists();
  }, [refreshLists]);

  // Scoping is a filter over the list, so the cache keeps every bank and switching scope costs no request.
  const scopedBanks = useMemo<ExamBankListEntry[]>(
    () => (courseId === undefined ? banks : banks.filter((entry) => isReadable(entry) && entry.source.courseId === courseId)),
    [banks, courseId],
  );

  // Derived from the list so a bank that became unreadable never appears, even while its entry is still cached.
  const loadedBanks = useMemo<LoadedBank[]>(
    () =>
      scopedBanks.filter(isReadable).flatMap((entry) => {
        const bank = bankCache.current.get(entry.slug);
        return bank ? [{ slug: entry.slug, bank }] : [];
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the cache is a ref; cacheVersion is the signal that it changed
    [scopedBanks, cacheVersion],
  );

  return { banks: scopedBanks, loadedBanks, generated, refreshLists, evict, reloadBank };
}
