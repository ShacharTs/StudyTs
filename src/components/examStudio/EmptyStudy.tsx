/** The Study tab's small parts: the empty state, the remove-source confirm and the old-server notice. */
import type { ReactNode } from 'react';
import { FolderOpen } from 'lucide-react';
import { EmptyState } from '../designNext/ui';
import { AppDialog } from '../designNext/ui/AppDialog';
import type { ExamBankListItem } from './shared/examStudioApi';
import { useStudyText, type StudyLabels } from './shared/studyLabels';
import css from './StudyTab.module.css';
import ui from './shared/session.module.css';

// The hand-filled bank has no file behind it: removing it deletes the typed questions themselves, so it says so.
export function RemoveSourceConfirm({ labels, bank, onCancel, onConfirm }: { labels: StudyLabels; bank: ExamBankListItem | undefined; onCancel: () => void; onConfirm: () => void }) {
  const t = useStudyText();
  const text = bank?.source.type === 'manual' ? t('removeManualText', { count: bank.questionCount }) : labels.sourcesRemoveText;
  return <AppDialog open onOpenChange={onCancel} title={labels.sourcesRemoveTitle} description={text} confirm={{ label: labels.sourcesRemove, cancelLabel: labels.cancel, onConfirm }} />;
}

interface EmptyStudyProps {
  labels: StudyLabels;
  addButton: ReactNode;
  restore: ReactNode;
  // On another computer the course starts with no source, and restoring is how its questions come back.
  offerRestore: boolean;
}

// Figma 06 "Study · No questions yet": the dashed EmptyState in the middle of the tab, Add questions then Restore.
export function EmptyStudy({ labels, addButton, restore, offerRestore }: EmptyStudyProps) {
  return (
    <div className={css.empty} data-testid="study-empty">
      <EmptyState icon={FolderOpen} title={labels.emptyTitle} hint={labels.empty} actions={<>{addButton}{offerRestore && restore}</>} />
    </div>
  );
}

// The page reloads new code on its own but the server does not, so a mismatch is named instead of failing one click at a time.
export function ServerNotice({ old }: { old: boolean }) {
  const t = useStudyText();
  return old ? <p className={ui.notice} role="alert">{t('serverOld')}</p> : null;
}
