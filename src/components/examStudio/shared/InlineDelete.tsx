/** A delete button that asks in place before moving anything to the trash. Used for one question and for a selection. */
import { useEffect, useId, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { IconButton } from '../../designNext/ui/IconButton';
import { useStudyText } from './studyLabels';
import { Button } from '@components/designNext/ui/Button';
import css from './session.module.css';

export interface InlineDeleteProps {
  label: string;
  question: string;
  onConfirm: () => void;
  /** Shows the ask as an icon button (Figma QuestionDetail header trash) instead of a text button. */
  icon?: LucideIcon;
}

export function InlineDelete({ label, question, onConfirm, icon }: InlineDeleteProps) {
  const t = useStudyText();
  const labelId = useId();
  const [asking, setAsking] = useState(false);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const askButton = useRef<HTMLButtonElement>(null);
  // Set only by Escape, which removes the focused button; the focus then returns to where the confirm was opened.
  const escaped = useRef(false);
  useEffect(() => {
    if (asking || !escaped.current) return;
    escaped.current = false;
    askButton.current?.focus();
  }, [asking]);
  // As in the AppDialog confirm step, Cancel takes the focus, so the button that opened this is not lost and Enter does not delete.
  useEffect(() => {
    if (asking) cancelButton.current?.focus();
  }, [asking]);
  if (!asking && icon) return <IconButton ref={askButton} icon={icon} label={label} onClick={() => setAsking(true)} />;
  if (!asking) {
    return (
      <div className={css.row}>
        <Button ref={askButton} onClick={() => setAsking(true)}>{label}</Button>
      </div>
    );
  }
  return (
    <div className={css.row} role="group" aria-labelledby={labelId} onKeyDown={(event) => {
      if (event.key !== 'Escape') return;
      // This Escape only closes the question; a window around it stays open.
      event.preventDefault();
      escaped.current = true;
      setAsking(false);
    }}>
      <span id={labelId} className={css.srOnly}>{label}</span>
      <span>{question}</span>
      <Button ref={cancelButton} onClick={() => setAsking(false)}>{t('cancel')}</Button>
      <Button variant="danger" onClick={() => {
        setAsking(false);
        onConfirm();
      }}>{t('moveToTrash')}</Button>
    </div>
  );
}
