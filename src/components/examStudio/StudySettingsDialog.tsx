/** The course's study settings: what the app keeps, what Overview shows, the AI source, and clearing history. Every change is saved at once. */
import { useId, useState, type ReactNode } from 'react';
import type { ClearScope, TrackingLevel } from '@core/shared/examBank';
import { AppDialog, AppDialogTitle } from '../designNext/ui/AppDialog';
import type { StudySettings, StudySettingsPatch } from './shared/examStudioApi';
import { TRACKING_TEXT, useStudyText, type StudyTextKey } from './shared/studyLabels';
import { Button } from '@components/designNext/ui/Button';
import seg from '../designNext/ui/SegmentedControl.module.css';
import css from './shared/session.module.css';
import { Checkbox } from '@components/designNext/ui/Checkbox';
import { areaLog } from '../../core/logger';

const examsLog = areaLog('exams');

export interface StudySettingsDialogProps {
  settings: StudySettings;
  connected: boolean;
  onSave: (next: StudySettingsPatch) => void;
  onClear: (scope: ClearScope) => Promise<void>;
  onClose: () => void;
  // The course backup, which loads and saves on its own.
  backup?: ReactNode;
}

const LEVELS: TrackingLevel[] = ['off', 'marks', 'full'];
const CLEAR: ReadonlyArray<{ scope: ClearScope; button: StudyTextKey; ask: StudyTextKey }> = [
  { scope: 'results', button: 'clearResults', ask: 'clearAskResults' },
  { scope: 'marks', button: 'clearMarks', ask: 'clearAskMarks' },
  { scope: 'all', button: 'clearBoth', ask: 'clearAskAll' },
];

interface Choice<V extends string> {
  value: V;
  text: StudyTextKey;
  disabled?: boolean;
}

interface ClearSectionProps {
  onClear: StudySettingsDialogProps['onClear'];
}

// Clearing study history: pick what to clear, confirm, then say how it went.
function ClearSection({ onClear }: ClearSectionProps) {
  const t = useStudyText();
  const [asking, setAsking] = useState<ClearScope | null>(null);
  const [cleared, setCleared] = useState<'done' | 'failed' | null>(null);
  const asked = CLEAR.find((entry) => entry.scope === asking);

  const clear = (scope: ClearScope) => {
    setAsking(null);
    onClear(scope).then(() => setCleared('done'), (error: unknown) => {
      examsLog.warn('Clearing study history failed', undefined, error);
      setCleared('failed');
    });
  };

  return (
    <>
      <span className={css.label}>{t('clearTitle')}</span>
      {asked ? (
        <div className={css.banner} role="alertdialog" aria-label={t(asked.button)}>
          <p>{t(asked.ask)}</p>
          <Button variant="ghost" onClick={() => setAsking(null)}>{t('cancel')}</Button>
          <Button variant="danger" onClick={() => clear(asked.scope)}>{t('clearDo')}</Button>
        </div>
      ) : (
        <div className={css.row}>
          {CLEAR.map(({ scope, button }) => (
            <Button key={scope} onClick={() => { setCleared(null); setAsking(scope); }}>{t(button)}</Button>
          ))}
        </div>
      )}
      {cleared === 'done' && <p className={css.muted} role="status">{t('clearDone')}</p>}
      {cleared === 'failed' && <p className={css.errorText} role="alert">{t('errorGeneric')}</p>}
    </>
  );
}

export function StudySettingsDialog({ settings, connected, onSave, onClear, onClose, backup }: StudySettingsDialogProps) {
  const t = useStudyText();
  const dateId = useId();

  // Review dates need the history that only Track everything keeps.
  const setLevel = (tracking: TrackingLevel) => onSave({ ...settings, tracking, showDueDates: tracking === 'full' && settings.showDueDates });

  const segment = <V extends string>(label: StudyTextKey, value: V, choices: Choice<V>[], pick: (next: V) => void) => (
    <div className={css.row}>
      <span className={css.muted}>{t(label)}</span>
      <div role="group" aria-label={t(label)} className={seg.seg}>
        {choices.map((choice) => (
          <button key={choice.value} type="button" className={seg.button} aria-pressed={value === choice.value} disabled={choice.disabled} onClick={() => pick(choice.value)}>
            {t(choice.text)}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <AppDialog open onOpenChange={onClose} width={540} initialFocus="dialog">
      <div className={css.settings}>
        <AppDialogTitle className={css.cardTitle}>{t('studySettingsTitle')}</AppDialogTitle>

        <span className={css.label}>{t('settingsKeeps')}</span>
        <div role="radiogroup" aria-label={t('settingsKeeps')} className={css.levels}>
          {LEVELS.map((level) => (
            <button key={level} type="button" role="radio" aria-checked={settings.tracking === level} className={css.type} onClick={() => setLevel(level)}>
              <b>{t(TRACKING_TEXT[level].name)}{level === 'marks' && <small className={css.muted}> · {t('trackDefault')}</small>}</b>
              <span>{t(TRACKING_TEXT[level].description)}</span>
            </button>
          ))}
        </div>
        <p className={css.muted}>{t('settingsPerSession')}</p>

        <hr className={css.divider} />
        <span className={css.label}>{t('settingsShow')}</span>
        <label className={css.toggle}>
          <Checkbox value={settings.showExamCountdown ? 'on' : 'off'} onChange={(checked) => onSave({ ...settings, showExamCountdown: checked })} />
          <span><b>{t('showCountdown')}</b></span>
        </label>
        <div className={css.row}>
          <label className={css.muted} htmlFor={dateId}>{t('examDateLabel')}</label>
          <input id={dateId} type="date" className={css.input} value={settings.examDate ?? ''} onChange={(event) => onSave({ ...settings, examDate: event.target.value || null })} />
        </div>
        <label className={css.toggle}>
          <Checkbox
            value={settings.showDueDates ? 'on' : 'off'}
            disabled={settings.tracking !== 'full'}
            onChange={(checked) => onSave({ ...settings, showDueDates: checked })}
          />
          <span><b>{t('showDue')}</b><small className={css.muted}>{t(settings.tracking === 'full' ? 'showDueText' : 'needsFull')}</small></span>
        </label>

        <hr className={css.divider} />
        <span className={css.label}>{t('settingsAi')}</span>
        {segment('studyFillLabel', settings.fillMissingAnswers, [
          { value: 'auto', text: 'studyFillAuto', disabled: !connected },
          { value: 'off', text: 'studySegOff' },
        ], (fillMissingAnswers) => onSave({ ...settings, fillMissingAnswers }))}
        {segment('studyUsingLabel', settings.answerSource, [
          { value: 'app', text: 'studyUsingApp' },
          { value: 'mcp', text: 'studyUsingMcp' },
        ], (answerSource) => onSave({ ...settings, answerSource }))}
        <p className={css.muted}>{t(settings.answerSource === 'mcp' ? 'studyHintMcp' : 'studyHintApp')}</p>

        {backup && (
          <>
            <hr className={css.divider} />
            {backup}
          </>
        )}

        <hr className={css.divider} />
        <ClearSection onClear={onClear} />

        <div className={css.dialogFooter}>
          <Button variant="primary" onClick={onClose}>{t('settingsDone')}</Button>
        </div>
      </div>
    </AppDialog>
  );
}
