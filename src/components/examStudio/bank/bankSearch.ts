import type { ExamBankQuestion } from '@core/shared/examBank';
import { isNotSeen, statusOf } from '../shared/sessionModel';
import { isAnswered, type StudyItem } from '../shared/studyModel';

export type BankFilter = 'all' | 'redo' | 'notSure' | 'starred' | 'superHard' | 'hard' | 'medium' | 'easy' | 'gotIt' | 'notSeen' | 'noKey';

// The bank shows what is stored, so "not seen" is judged by marks alone, as at Just my marks.
const STATUS_FILTERS: readonly BankFilter[] = ['redo', 'notSure', 'gotIt'];
const SPECIAL_FILTERS: Partial<Record<BankFilter, (question: ExamBankQuestion) => boolean>> = {
  all: () => true,
  starred: (question) => question.marks?.starred === true,
  notSeen: (question) => isNotSeen(question, 'marks'),
  noKey: (question) => !isAnswered(question),
};

function matchesMark(question: ExamBankQuestion, filter: BankFilter): boolean {
  const special = SPECIAL_FILTERS[filter];
  if (special) return special(question);
  if (STATUS_FILTERS.includes(filter)) return statusOf(question) === filter;
  return question.marks?.difficulty === filter;
}

// Figma search: `type:choice` / `type:open` and `source:name` (quoted when it has spaces) narrow the list; the rest is free text.
function parseSearch(raw: string): { text: string; type: string; source: string } {
  let type = '';
  let source = '';
  const text = raw.replace(/\b(type|source):(?:"([^"]*)"|(\S+))/gi, (_, key: string, quoted?: string, bare?: string) => {
    const value = quoted ?? bare ?? '';
    if (key.toLowerCase() === 'source') source = value;
    else type = /^(open|written)/i.test(value) ? 'openEnded' : 'multipleChoice';
    return '';
  });
  return { text: text.trim().toLowerCase(), type, source };
}

export const sourceToken = (name: string): string => (name ? `source:${/\s/.test(name) ? `"${name}"` : name} ` : '');

function matchesSearch({ question }: StudyItem, needle: string): boolean {
  const tags = (question.marks?.tags ?? []).map((tag) => `#${tag}`);
  return [question.text, question.marks?.note ?? '', ...tags].some((text) => text.toLowerCase().includes(needle));
}

/** The questions the bank lists for a mark filter and a search line. */
export function filterBank(items: StudyItem[], filter: BankFilter, search: string): StudyItem[] {
  const { text, type, source } = parseSearch(search);
  return items.filter((item) =>
    matchesMark(item.question, filter)
    && (type === '' || item.question.type === type)
    && (source === '' || item.bankFilename === source)
    && (text === '' || matchesSearch(item, text)));
}
