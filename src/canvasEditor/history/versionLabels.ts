// Text for a version row: when it was kept and what replaced it.
import type { VersionSummary } from './versionHistoryApi';

type Translate = (key: string) => string;

function sameDay(a: Date, b: Date): boolean {
  return a.toDateString() === b.toDateString();
}

export function versionWhen(iso: string, lang: string, t: Translate, now = new Date()): string {
  const at = new Date(iso);
  if (sameDay(at, now)) {
    const time = new Intl.DateTimeFormat(lang, { timeStyle: 'short' }).format(at);
    return t('history.today').replace('{time}', time);
  }
  return new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(at);
}

export function versionSource(version: VersionSummary, t: Translate): string {
  return t(`history.source.${version.source}`);
}

// "1 page", "3 pages": one key for exactly one, another for every other count.
function counted(n: number, one: string, many: string, t: Translate): string {
  return n === 1 ? t(one) : t(many).replace('{n}', String(n));
}

export function versionStats(version: VersionSummary, t: Translate): string {
  return `${counted(version.pages, 'history.pageOne', 'history.pageMany', t)} · ${counted(version.objects, 'history.objectOne', 'history.objectMany', t)}`;
}
