/** The question bank: one search, filters by mark, type and source, and rows that open the question on its own page. */
import { useEffect, useId, useRef, useState } from 'react';
import { BulkBar } from './BulkBar';
import { ExportDialog } from './ExportDialog';
import { NoteAndTags, QuestionPage, type RenderAnswer } from './QuestionPage';
import { NOT_TRIED, type Tried } from '../shared/studyModel';
import { InlineDelete } from '../shared/InlineDelete';
import { ChevronRight, Download, FileText, ListChecks, Search, Trash2 } from 'lucide-react';
import { Checkbox, EmptyState, IconButton, Pill } from '../../designNext/ui';
import { QuestionContent } from '../shared/QuestionContent';
import { MarkChips, RowMarks } from '../shared/MarkChips';
import type { MarkPatch } from '@core/shared/examBank';
import { markCounts } from '../shared/sessionModel';
import { isAiUnchecked, isAnswered, itemKey, type StudyItem } from '../shared/studyModel';
import { useStudyText, type StudyTextKey } from '../shared/studyLabels';
import { filterBank, sourceToken } from './bankSearch';
import css from '../shared/session.module.css';
import bank from './QuestionBank.module.css';

export type { BankFilter } from './bankSearch';
import type { BankFilter } from './bankSearch';

export interface QuestionBankProps {
  items: StudyItem[];
  filter: BankFilter;
  // The source selected when the bank opens.
  initialSource?: string;
  // The question already open when the bank is shown, by item key.
  initialOpenKey?: string | null;
  onFilter: (filter: BankFilter) => void;
  onMark: (item: StudyItem, patch: MarkPatch) => void;
  // Called only after the inline confirm; the caller deletes and reloads.
  onDelete: (item: StudyItem) => void;
  // The same two for every selected question at once.
  onMarkMany: (items: StudyItem[], patch: MarkPatch) => void;
  onDeleteMany: (items: StudyItem[]) => void;
  // The key, explanation, editing and AI actions for one question.
  renderAnswer: RenderAnswer;
}

const FILTERS: ReadonlyArray<{ value: BankFilter; text: StudyTextKey }> = [
  { value: 'all', text: 'studyFilterAll' }, { value: 'redo', text: 'markRedo' }, { value: 'notSure', text: 'markNotSure' },
  { value: 'starred', text: 'markStarred' }, { value: 'superHard', text: 'markSuperHard' }, { value: 'hard', text: 'markHard' },
  { value: 'medium', text: 'markMedium' }, { value: 'easy', text: 'markEasy' }, { value: 'gotIt', text: 'markGotIt' },
  { value: 'notSeen', text: 'filterNotSeen' }, { value: 'noKey', text: 'studyNoKey' },
];

interface BankRowProps {
  item: StudyItem;
  detailId: string;
  selected: boolean;
  scrollTo: boolean;
  checked: boolean;
  onCheck: (checked: boolean) => void;
  onOpen: () => void;
}

function BankRow({ item, detailId, selected, scrollTo, checked, onCheck, onOpen }: BankRowProps) {
  const t = useStudyText();
  const { question } = item;
  const labels = { code: t('studyContentCode'), figure: t('studyContentFigure') };
  const row = useRef<HTMLLIElement>(null);
  useEffect(() => {
    // Optional because a test page has no scrolling.
    if (scrollTo) row.current?.scrollIntoView?.({ block: 'center' });
  }, [scrollTo]);
  return (
    <li ref={row} className={bank.row} data-selected={selected}>
      <Checkbox value={checked ? 'on' : 'off'} aria-label={t('bulkSelectRow')} aria-describedby={`${detailId}-title`} onChange={onCheck} />
      <button type="button" className={bank.rowButton} aria-current={selected || undefined} onClick={onOpen}>
        <ChevronRight className={bank.chevron} aria-hidden="true" />
        <span className={bank.rowText}>
          <span id={`${detailId}-title`} className={bank.rowTitle} dir="auto">
            <QuestionContent text={question.text} inline labels={labels} />
          </span>
          <span className={bank.rowMeta}>
            {`${t(question.type === 'multipleChoice' ? 'runChoice' : 'runOpen')} · ${item.bankFilename}`}
            {!isAnswered(question) && <span className={bank.warn}> · {t('studyNoKey')}</span>}
            {isAiUnchecked(question) && <span className={bank.warn}> · {t('studyAiNotChecked')}</span>}
          </span>
        </span>
      </button>
      <RowMarks question={question} />
    </li>
  );
}

interface BankDetailProps {
  item: StudyItem;
  onOpenPage: () => void;
  onMark: QuestionBankProps['onMark'];
  onDelete: (item: StudyItem) => void;
  renderAnswer: RenderAnswer;
}

// Figma QuestionDetail: the picked question beside the list, with its page, edit and delete actions, the answer, notes and marks.
function BankDetail({ item, onOpenPage, onMark, onDelete, renderAnswer }: BankDetailProps) {
  const t = useStudyText();
  const { question } = item;
  const labels = { code: t('studyContentCode'), figure: t('studyContentFigure') };
  return (
    <aside className={bank.detail} aria-label={t('pageDialog')}>
      <div className={bank.detailHead}>
        <Pill tone="neutral">{t(question.type === 'multipleChoice' ? 'runChoice' : 'runOpen')}</Pill>
        <span className={bank.rowMeta} dir="auto">{item.bankFilename}</span>
        <span className={bank.detailActions}>
          <IconButton icon={FileText} label={t('bankOpenPage')} aria-haspopup="dialog" onClick={onOpenPage} />
          {/* Edit lives in the answer below (Edit question), next to the key it changes. */}
          <InlineDelete key={question.id} icon={Trash2} label={t('deleteQuestion')} question={t('deleteQuestionText')} onConfirm={() => onDelete(item)} />
        </span>
      </div>
      <h3 className={bank.detailTitle} dir="auto"><QuestionContent text={question.text} figures={question.figures} labels={labels} /></h3>
      {renderAnswer(item)}
      <NoteAndTags key={`${question.id}|${question.marks?.note ?? ''}|${(question.marks?.tags ?? []).join()}`} item={item} onMark={onMark} />
      <div className={bank.detailMarks}>
        <span className={bank.caps}>{t('runYourMarks')}</span>
        <MarkChips question={question} onMark={(patch) => onMark(item, patch)} />
      </div>
    </aside>
  );
}

interface PageHostProps extends Pick<QuestionBankProps, 'items' | 'onMark' | 'onDelete' | 'renderAnswer'> {
  page: { key: string; order: string[] };
  onStep: (key: string) => void;
  onClose: () => void;
}

// The question page over the bank, stepping through the order fixed when it opened. Keyed by page.key so answers never persist across questions or reopens.
function PageHost({ items, page, onStep, onClose, onMark, onDelete, renderAnswer }: PageHostProps) {
  const [tried, setTried] = useState<Tried>(NOT_TRIED);
  const byKey = new Map(items.map((item) => [itemKey(item), item]));
  // A question deleted meanwhile drops out of the order.
  const order = page.order.filter((key) => byKey.has(key));
  const item = byKey.get(page.key);
  if (!item) return null;
  return (
    <QuestionPage
      item={item}
      position={order.indexOf(page.key) + 1}
      total={order.length}
      tried={tried}
      onTried={setTried}
      onStep={(by) => onStep(order[order.indexOf(page.key) + by])}
      onClose={onClose}
      onMark={onMark}
      onDelete={(deleted) => {
        onClose();
        onDelete(deleted);
      }}
      renderAnswer={renderAnswer}
    />
  );
}

// Figma Mark filter chips: All plus every mark some question has, each with its count.
function MarkFilter({ items, filter, onFilter }: Pick<QuestionBankProps, 'items' | 'filter' | 'onFilter'>) {
  const t = useStudyText();
  const counts = markCounts(items, 'marks', new Date());
  const countOf = (value: BankFilter) => (value === 'all' ? items.length : counts[value]);
  return (
    <div className={css.row} role="group" aria-label={t('bankMarkFilter')}>
      {FILTERS.filter(({ value }) => value === 'all' || value === filter || countOf(value) > 0).map(({ value, text }) => (
        <button key={value} type="button" className={css.chip} aria-pressed={filter === value} onClick={() => onFilter(value)}>
          {t(text)} <span>{countOf(value)}</span>
        </button>
      ))}
    </div>
  );
}

// The right side: the picked question, or a hint to pick one. The page covers it while open, so the caller leaves it out then.
function DetailPane({ item, ...rest }: Omit<BankDetailProps, 'item'> & { item: StudyItem | undefined }) {
  const t = useStudyText();
  if (!item) return <aside className={bank.detail}><EmptyState icon={ListChecks} title={t('bankPickTitle')} hint={t('bankPickHint')} /></aside>;
  return <BankDetail key={itemKey(item)} item={item} {...rest} />;
}

export function QuestionBank({ items, initialSource = '', initialOpenKey = null, filter, onFilter, onMark, onDelete, onMarkMany, onDeleteMany, renderAnswer }: QuestionBankProps) {
  const t = useStudyText();
  const detailId = useId();
  // The source a list opened on is part of the search, so it shows and can be cleared like any other filter.
  const [search, setSearch] = useState(() => sourceToken(initialSource));
  // The open page and the order it steps through, fixed when it opens so a new mark cannot move the student elsewhere.
  const [page, setPage] = useState<{ key: string; order: string[] } | null>(null);
  // The last question pressed stays marked after it is closed, so it can be found again in a long list.
  const [selectedKey, setSelectedKey] = useState<string | null>(initialOpenKey);
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set());
  const [exporting, setExporting] = useState(false);
  const toggled = (keys: ReadonlySet<string>, key: string, on: boolean) => new Set(on ? [...keys, key] : [...keys].filter((entry) => entry !== key));

  const shown = filterBank(items, filter, search);
  // Only what is on screen is acted on, so a filter can never hide a question that is about to be deleted.
  const picked = shown.filter((item) => checked.has(itemKey(item)));

  const selectedItem = items.find((item) => itemKey(item) === selectedKey);

  return (
    <div className={bank.split}>
    <div className={bank.listColumn}>
      <div className={bank.searchRow}>
        <label className={css.search}>
          <Search size={13} aria-hidden="true" />
          <input type="search" aria-label={t('bankSearch')} placeholder={t('bankSearch')} value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <IconButton icon={Download} label={t('exportButton')} aria-haspopup="dialog" disabled={shown.length === 0} onClick={() => setExporting(true)} />
      </div>

      <MarkFilter items={items} filter={filter} onFilter={onFilter} />

      {picked.length > 0 && (
        <BulkBar
          items={picked}
          onMark={onMarkMany}
          onDelete={(items) => {
            setChecked(new Set());
            onDeleteMany(items);
          }}
          onClear={() => setChecked(new Set())}
        />
      )}

      {exporting && <ExportDialog items={picked.length > 0 ? picked : shown} selected={picked.length > 0} onClose={() => setExporting(false)} />}

      <ul className={bank.list}>
        {shown.length === 0 && <li className={bank.none}>{t('bankNoMatch')}</li>}
        {shown.map((item) => {
          const key = itemKey(item);
          return (
            <BankRow
              key={key}
              item={item}
              detailId={`${detailId}-${key}`}
              selected={selectedKey === key}
              // Only the row the bank was opened on scrolls to itself; a row pressed by hand is already in view.
              scrollTo={initialOpenKey === key}
              onOpen={() => setSelectedKey(key)}
              checked={checked.has(key)}
              onCheck={(on) => setChecked(toggled(checked, key, on))}
            />
          );
        })}
      </ul>
    </div>

      {!page && (
        <DetailPane
          item={selectedItem}
          onOpenPage={() => setPage({ key: selectedKey ?? '', order: shown.map(itemKey) })}
          onMark={onMark}
          onDelete={(item) => {
            setSelectedKey(null);
            onDelete(item);
          }}
          renderAnswer={renderAnswer}
        />
      )}

      {page && (
        <PageHost
          key={page.key}
          items={items}
          page={page}
          onStep={(key) => {
            setPage({ ...page, key });
            setSelectedKey(key);
          }}
          onClose={() => setPage(null)}
          onMark={onMark}
          onDelete={onDelete}
          renderAnswer={renderAnswer}
        />
      )}
    </div>
  );
}
