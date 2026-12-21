/**
 * Overview: counts by the student's marks, what is next in words and the session picker. No percentages, and no topics: the course is the topic.
 * Figma 06 Study for exams (B): the recommended session card, "Or pick a session" with the other types, then an aside
 * with the countdown StatCard, Your marks (KeyValueRows) and the SessionPreviewCard.
 */
import { useMemo, useState } from 'react';
import type { TrackingLevel } from '@core/shared/examBank';
import type { StudySettings } from '../shared/examStudioApi';
import { itemKey, type StudyItem } from '../shared/studyModel';
import { MarkBadges } from '../shared/MarkChips';
import { QuestionContent } from '../shared/QuestionContent';
import { StatsForNerds } from './StatsForNerds';
import {
  daysToExam, markCounts, nextUpLines, pickSession,
  type MarkCounts, type NextUpLine, type SessionType,
} from '../shared/sessionModel';
import { TRACKING_TEXT, useStudyText, type StudyText, type StudyTextKey } from '../shared/studyLabels';
import { CirclePlay } from 'lucide-react';
import { Button, GroupLabel, SectionHeader, Select } from '../../designNext/ui';
import seg from '../../designNext/ui/SegmentedControl.module.css';
import css from './StudyOverview.module.css';

export interface SessionRequest {
  type: SessionType;
  count: number;
  // For this session only; the course setting stays as it is.
  tracking: TrackingLevel;
  // Fixes any shuffling, so the session asks what the preview listed.
  seed: number;
}

// The question bank filter a count opens.
type CountFilter = 'redo' | 'notSure' | 'superHard' | 'hard' | 'notSeen' | 'starred';

export interface StudyOverviewProps {
  items: StudyItem[];
  settings: StudySettings;
  now: Date;
  onStart: (request: SessionRequest) => void;
  onShowBank: (filter: CountFilter) => void;
}

const TRACKING_LEVELS: TrackingLevel[] = ['off', 'marks', 'full'];
const NOTE_TEXT: Record<TrackingLevel, StudyTextKey> = { off: 'noteOff', marks: 'noteMarks', full: 'noteFull' };

// Warn marks the counts that ask for work (Figma "Your marks": redo, not sure and super hard in the warning colour).
const COUNTS: ReadonlyArray<{ filter: CountFilter; text: StudyTextKey; warn?: boolean }> = [
  { filter: 'redo', text: 'countRedo', warn: true },
  { filter: 'notSure', text: 'countNotSure', warn: true },
  { filter: 'superHard', text: 'countSuperHard', warn: true },
  { filter: 'hard', text: 'countHard' },
  { filter: 'notSeen', text: 'countNotSeen' },
  { filter: 'starred', text: 'countStarred' },
];

const SIZES = [5, 10, 20];
const SIZED: ReadonlySet<SessionType> = new Set<SessionType>(['next', 'hard', 'notSeen', 'mock']);
// A mock exam is longer than a practice session, and its timer gives 1.5 minutes for each question.
const MOCK_FACTOR = 2;
export const MOCK_SECONDS_PER_QUESTION = 90;

function typeHint(t: StudyText, type: SessionType, counts: MarkCounts, size: number): string {
  switch (type) {
    case 'next': return t('typeNextHint');
    case 'redo': return t('typeCount', { count: counts.redo });
    case 'hard': return t('typeCount', { count: counts.hard + counts.superHard });
    case 'notSure': return t('typeCount', { count: counts.notSure });
    case 'starred': return t('typeCount', { count: counts.starred });
    case 'notSeen': return t('typeCount', { count: counts.notSeen });
    case 'mock': return t('typeMockHint', { count: size * MOCK_FACTOR, minutes: Math.ceil((size * MOCK_FACTOR * MOCK_SECONDS_PER_QUESTION) / 60) });
    case 'lastLook': return t('typeLastLookHint');
  }
}

const TYPE_TEXT: Record<SessionType, StudyTextKey> = {
  next: 'typeNext', redo: 'typeRedo', hard: 'typeHard', notSure: 'typeNotSure', starred: 'typeStarred',
  notSeen: 'typeNotSeen', mock: 'typeMock', lastLook: 'typeLastLook',
};
const BASE_TYPES: SessionType[] = ['next', 'redo', 'hard', 'notSure', 'starred', 'notSeen', 'mock'];

const LINE_KEYS: Record<NextUpLine['kind'], StudyTextKey> = {
  due: 'nextDue',
  redo: 'nextRedo',
  superHard: 'nextSuperHard',
  notSure: 'nextNotSure',
  notSeen: 'nextNotSeen',
  nothingMarked: 'nextNothing',
};

function lineText(t: StudyText, line: NextUpLine): string {
  return line.kind === 'nothingMarked' ? t(LINE_KEYS[line.kind]) : t(LINE_KEYS[line.kind], { count: line.count });
}

// Figma StatCard: the exam countdown, in the warning tone in the final week.
function CountdownCard({ days }: { days: number }) {
  const t = useStudyText();
  const final = days <= 7;
  return (
    <section className={`${css.stat} ${final ? css.statWarn : ''}`}>
      <b className={css.statValue}>{days === 0 ? t('examToday') : t('countdownDays', { count: days })}</b>
      <p className={css.statNote}>{t(final ? 'countdownFinal' : 'countdownBefore')}</p>
    </section>
  );
}

// The two facts the student can switch on, as StatCards. With neither, nothing is drawn.
function Facts({ settings, days, due }: { settings: StudySettings; days: number | undefined; due: number }) {
  const t = useStudyText();
  const countdown = settings.showExamCountdown && days !== undefined && days >= 0 ? days : undefined;
  const dueShown = settings.tracking === 'full' && settings.showDueDates;
  return (
    <>
      {countdown !== undefined && <CountdownCard days={countdown} />}
      {dueShown && <section className={css.stat}><b className={css.statValue}>{t('dueCard', { count: due })}</b></section>}
    </>
  );
}

// Figma "Your marks": KeyValueRows in a card. Each row opens the question bank on that filter.
function YourMarks({ counts, onShowBank }: { counts: MarkCounts; onShowBank: (filter: CountFilter) => void }) {
  const t = useStudyText();
  return (
    <ul className={css.marks} aria-label={t('countsLabel')}>
      {COUNTS.map(({ filter, text, warn }) => (
        <li key={filter}>
          <button type="button" className={css.markRow} aria-label={t('countShow', { name: t(text), count: counts[filter] })} onClick={() => onShowBank(filter)}>
            <span className={css.markKey}>{t(text)}</span>
            <span className={`${css.markValue} ${warn && counts[filter] > 0 ? css.warn : ''}`}>{counts[filter]}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const PREVIEW_SIZE = 12;

// What the chosen session will ask, so the choice is made on the questions and not only on their number. Figma: SessionPreviewCard.
function SessionPreview({ items, secret }: { items: StudyItem[]; secret: boolean }) {
  const t = useStudyText();
  const labels = { code: t('studyContentCode'), figure: t('studyContentFigure') };
  const body = () => {
    if (secret) return <p className={css.muted}>{t('previewMock')}</p>;
    // The line under Start already says why there is nothing, so the list is simply empty.
    if (items.length === 0) return null;
    return (
      <>
        <ol className={css.preview}>
          {items.slice(0, PREVIEW_SIZE).map((item) => (
            <li key={itemKey(item)}>
              <span className={css.previewText} dir="auto"><QuestionContent text={item.question.text} inline labels={labels} /></span>
              <MarkBadges question={item.question} />
            </li>
          ))}
        </ol>
        {items.length > PREVIEW_SIZE && <p className={css.muted}>{t('previewMore', { count: items.length - PREVIEW_SIZE })}</p>}
      </>
    );
  };
  return (
    <section className={css.previewCard} aria-label={t('previewTitle')}>
      <div className={css.previewHead}>
        <h3 className={css.previewTitle}>{t('previewTitle')}</h3>
        {!secret && <span className={css.previewCount}>{t('typeCount', { count: items.length })}</span>}
      </div>
      {body()}
    </section>
  );
}

interface RecommendedProps {
  chosen: SessionType;
  questions: number;
  lines: NextUpLine[];
  hint: string;
  empty: boolean;
  onStart: () => void;
  onBackToNext: () => void;
}

// Figma: "Recommended session" (ContinueHero layout). Big question count, the chosen session and why, and the one accent action.
function Recommended({ chosen, questions, lines, hint, empty, onStart, onBackToNext }: RecommendedProps) {
  const t = useStudyText();
  const mock = chosen === 'mock';
  return (
    <section className={css.hero} aria-label={t('nextUpTitle')}>
      <div className={css.counter}>
        <span className={css.counterValue}>{questions}</span>
        <span className={css.counterOf}>{mock ? t('heroMockMinutes', { minutes: Math.ceil((questions * MOCK_SECONDS_PER_QUESTION) / 60) }) : t('heroQuestions')}</span>
      </div>
      <span className={css.rule} aria-hidden="true" />
      <div className={css.heroBody}>
        <GroupLabel>{t('heroLabel')}</GroupLabel>
        <h3 className={css.heroTitle}>{t(TYPE_TEXT[chosen])}</h3>
        {chosen === 'next' ? (
          <ol className={css.nextUp}>
            {lines.map((line) => <li key={line.kind}>{lineText(t, line)}</li>)}
          </ol>
        ) : (
          <p className={css.heroHint}>{hint}</p>
        )}
      </div>
      <div className={css.heroActions}>
        <Button variant="accent" icon={CirclePlay} disabled={empty} onClick={onStart}>{t('startSession')}</Button>
        {chosen !== 'next' && <Button variant="ghost" size="sm" onClick={onBackToNext}>{t('typeNext')}</Button>}
      </div>
    </section>
  );
}

export function StudyOverview({ items, settings, now, onStart, onShowBank }: StudyOverviewProps) {
  const t = useStudyText();
  const { tracking, showDueDates, examDate } = settings;
  const [type, setType] = useState<SessionType>('next');
  const [size, setSize] = useState(10);
  // Null follows the course setting, so changing it in Settings changes this select too.
  const [sessionTracking, setSessionTracking] = useState<TrackingLevel | null>(null);

  const counts = useMemo(() => markCounts(items, tracking, now), [items, tracking, now]);
  const lines = useMemo(() => nextUpLines(items, { tracking, showDueDates, now }), [items, tracking, showDueDates, now]);
  const days = daysToExam(examDate, now);
  const types: SessionType[] = days === 1 ? ['lastLook', ...BASE_TYPES] : BASE_TYPES;
  const chosen = types.includes(type) ? type : 'next';
  const level = sessionTracking ?? tracking;
  const [seed] = useState(() => Date.now());

  const request = (sessionType: SessionType): SessionRequest => ({
    type: sessionType,
    count: sessionType === 'mock' ? size * MOCK_FACTOR : size,
    tracking: level,
    seed,
  });
  const picked = pickSession(items, chosen, { ...request(chosen), showDueDates, examDate, now });
  const empty = picked.length === 0;

  return (
    <div className={css.frame}>
      <div className={css.overview}>
        <div className={css.session}>
          <Recommended
            chosen={chosen}
            questions={chosen === 'mock' ? request('mock').count : picked.length}
            lines={lines}
            hint={typeHint(t, chosen, counts, size)}
            empty={empty}
            onStart={() => onStart(request(chosen))}
            onBackToNext={() => setType('next')}
          />
          <p className={css.note}>{t(empty ? 'nothingForType' : NOTE_TEXT[level])}</p>

          <section className={css.other}>
            <SectionHeader title={t('pickSession')} id="study-session-label" />
            <div role="radiogroup" aria-labelledby="study-session-label" className={css.types}>
              {types.filter((entry) => entry !== 'next').map((entry) => (
                <button key={entry} type="button" role="radio" aria-checked={chosen === entry} className={css.type} onClick={() => setType(entry)}>
                  <span className={css.radio} aria-hidden="true" />
                  <span className={css.typeText}>
                    <b>{t(TYPE_TEXT[entry])}</b>
                    <span>{typeHint(t, entry, counts, size)}</span>
                  </span>
                </button>
              ))}
            </div>
            <div className={css.options}>
              {SIZED.has(chosen) && (
                <span className={css.inlineField}>
                  {t('howMany')}
                  <span role="group" aria-label={t('howMany')} className={seg.seg}>
                    {SIZES.map((value) => (
                      <button key={value} type="button" className={seg.button} aria-pressed={size === value} onClick={() => setSize(value)}>
                        {chosen === 'mock' ? value * MOCK_FACTOR : value}
                      </button>
                    ))}
                  </span>
                </span>
              )}
              <label className={css.inlineField}>
                {t('thisSession')}
                <Select className={css.select} value={level} onChange={(event) => setSessionTracking(event.target.value as TrackingLevel)}>
                  {TRACKING_LEVELS.map((value) => <option key={value} value={value}>{t(TRACKING_TEXT[value].name)}</option>)}
                </Select>
              </label>
            </div>
          </section>
          <StatsForNerds items={items} tracking={tracking} />
        </div>

        <aside className={css.aside}>
          <Facts settings={settings} days={days} due={counts.due} />
          <YourMarks counts={counts} onShowBank={onShowBank} />
          <SessionPreview items={picked} secret={chosen === 'mock'} />
        </aside>
      </div>
    </div>
  );
}
