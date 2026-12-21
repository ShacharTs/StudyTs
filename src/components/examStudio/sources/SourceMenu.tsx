// One Options menu per source. Hide, read again and remove live inside it, so a stray click on the row can never remove a source.
import { Menu } from '@components/designNext/ui/Menu';
import type { StudyLabels } from '../shared/studyLabels';

export interface SourceMenuProps {
  labels: StudyLabels;
  name: string;
  hidden: boolean;
  reading: boolean;
  canReread: boolean;
  onToggleHidden: () => void;
  onRead: () => void;
  onRemove: () => void;
}

export function SourceMenu({ labels, name, hidden, reading, canReread, onToggleHidden, onRead, onRemove }: SourceMenuProps) {
  return (
    <Menu
      label={`${labels.sourcesOptions}: ${name}`}
      align="start"
      items={[
        { label: hidden ? labels.sourcesShow : labels.sourcesHide, title: hidden ? labels.sourcesShowTip : labels.sourcesHideTip, onSelect: onToggleHidden },
        { label: canReread ? labels.sourcesReadAgain : labels.sourcesNoPdf, title: labels.sourcesReadTip, disabled: reading || !canReread, onSelect: onRead },
        { label: labels.sourcesRemove, title: labels.sourcesRemoveTip, danger: true, onSelect: onRemove },
      ]}
    />
  );
}
