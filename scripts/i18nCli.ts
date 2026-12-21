// CLI utilities for i18n pack checking and template generation.

import {
  resolveLocalesDir,
  readLocalePacks,
  writeTemplate,
  findPlaceholderMismatches,
  LoadedLocale,
} from '../server/utils/localeDirectory.js';
import { getTranslationLeaves, TranslationLeaf } from '../src/i18n/translationKeys.js';
import { LOCALE_CODE_PATTERN, RESERVED_LOCALE_CODES } from '../src/core/shared/localePackLimits.js';

export interface CheckOptions {
  strict?: boolean;
  all?: boolean;
}

function formatPackReport(
  item: LoadedLocale,
  leaves: Map<string, TranslationLeaf>,
  knownKeys: ReadonlySet<string>,
  opts: CheckOptions
): { lines: string[]; hasError: boolean } {
  const { pack, issues, file } = item;
  const lines: string[] = [];
  let hasError = false;

  const total = leaves.size;
  const translatedCount = Object.keys(pack.strings).length;
  const pct = Math.round((translatedCount / total) * 100);

  lines.push(`${pack.meta.code} (${file}): ${translatedCount}/${total} translated (${pct}%)`);

  for (const issue of issues) {
    lines.push(`  [${issue.level}] ${issue.message}`);
    if (issue.level === 'error') hasError = true;
  }

  const placeholderIssues = findPlaceholderMismatches(pack, leaves);
  for (const issue of placeholderIssues) {
    lines.push(`  [warning] ${issue.message}`);
  }

  const missingKeys = Array.from(knownKeys).filter((k) => !pack.strings[k]);
  if (missingKeys.length > 0) {
    if (opts.strict) hasError = true;
    lines.push(missingLine(missingKeys, opts.all));
  }

  return { lines, hasError };
}

// "missing (N): a, b, c" showing the first five unless `all`.
function missingLine(missingKeys: string[], all?: boolean): string {
  const displayCount = all ? missingKeys.length : Math.min(5, missingKeys.length);
  const shown = missingKeys.slice(0, displayCount);
  return `  missing (${missingKeys.length}): ${shown.join(', ')}${missingKeys.length > displayCount ? ' ... (use --all)' : ''}`;
}

export async function runCheck(
  dir: string = resolveLocalesDir(),
  opts: CheckOptions = {}
): Promise<{ exitCode: 0 | 1; report: string }> {
  const leaves = getTranslationLeaves();
  const knownKeys = new Set(leaves.keys());
  const { packs, rejected } = await readLocalePacks(dir, knownKeys);

  const lines: string[] = [];
  let hasErrors = rejected.length > 0;

  for (const rej of rejected) {
    lines.push(`FAIL  ${rej.file}:`, ...rej.issues.map((issue) => `  [${issue.level}] ${issue.message}`));
  }

  for (const item of packs) {
    const packRes = formatPackReport(item, leaves, knownKeys, opts);
    lines.push(...packRes.lines);
    if (packRes.hasError) hasErrors = true;
  }

  if (packs.length === 0 && rejected.length === 0) {
    lines.push(`No locale packs found in ${dir}`);
  }

  return { exitCode: hasErrors ? 1 : 0, report: lines.join('\n') };
}

const isUsableLocaleCode = (code: string): boolean => LOCALE_CODE_PATTERN.test(code) && !RESERVED_LOCALE_CODES.includes(code);

export async function runNew(
  dir: string = resolveLocalesDir(),
  code: string,
  opts: { nativeName?: string; englishName?: string } = {}
): Promise<{ exitCode: 0 | 1; message: string }> {
  const cleanCode = (code ?? '').trim().toLowerCase();
  if (!isUsableLocaleCode(cleanCode)) {
    return {
      exitCode: 1,
      message: `Invalid or reserved locale code: "${code}". Must match /^[a-z]{2,3}(-[A-Z]{2})?$/ and not be reserved.`,
    };
  }

  const leaves = getTranslationLeaves();
  try {
    const filePath = await writeTemplate(dir, cleanCode, leaves, opts.nativeName ?? cleanCode, opts.englishName ?? cleanCode);
    return {
      exitCode: 0,
      message: `Created new locale template at ${filePath} (${leaves.size} strings to translate).`,
    };
  } catch (err) {
    return {
      exitCode: 1,
      message: (err as Error).message,
    };
  }
}
