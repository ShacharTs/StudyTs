import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { clampToField, scrubbedValue } from './fieldCommit';
import styles from './PropertiesPanel.module.css';

interface NumberScrubFieldProps {
  id: string;
  value: number;
  /** Accessible name of the input; the visible prefix is only a handle. */
  axisLabel: string;
  /** Letter that acts as the scrub handle. Omitted for fields that are typed only. */
  prefix?: string;
  min?: number;
  max?: number;
  /** A compact field is a fixed 64 px box for short values such as a font size. */
  compact?: boolean;
  disabled?: boolean;
  disabledHint?: string;
  scrubHint?: string;
  onChange: (value: number) => void;
  onReset: () => void;
}

interface ScrubState {
  pointerId: number;
  startX: number;
  startValue: number;
}

/**
 * Typed edits commit once, on Enter or blur, and only when the user changed the text.
 * Drags commit live; the store coalesces them into one undo step.
 */
export function NumberScrubField({
  id, value, axisLabel, prefix, min, max, compact, disabled, disabledHint, scrubHint, onChange, onReset,
}: NumberScrubFieldProps) {
  // A dragged object sits at a fractional millimetre (36.6234832127888); the box shows two decimals at most.
  // The stored value is untouched unless the user edits the text.
  const shown = String(Math.round(value * 100) / 100);
  const [draft, setDraft] = useState(shown);
  const dirty = useRef(false);
  const scrub = useRef<ScrubState | null>(null);

  // A value that changes outside typing (a drag, undo, another object) replaces the draft.
  useEffect(() => {
    if (!dirty.current) setDraft(shown);
  }, [shown]);

  const commitDraft = () => {
    if (!dirty.current) return;
    dirty.current = false;
    const parsed = Number(draft);
    if (draft.trim() === '' || Number.isNaN(parsed)) {
      setDraft(shown);
      return;
    }
    onChange(clampToField(parsed, min, max));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      commitDraft();
    } else if (e.key === 'Escape') {
      // Stops here so Escape restores the field instead of closing the panel or clearing the selection.
      e.stopPropagation();
      dirty.current = false;
      setDraft(shown);
    }
  };

  const onScrubDown = (e: PointerEvent<HTMLSpanElement>) => {
    if (disabled) return;
    // Capture keeps the drag alive when the pointer leaves the handle.
    e.currentTarget.setPointerCapture?.(e.pointerId);
    scrub.current = { pointerId: e.pointerId, startX: e.clientX, startValue: Number(value) || 0 };
  };

  const onScrubMove = (e: PointerEvent<HTMLSpanElement>) => {
    const s = scrub.current;
    if (!s || s.pointerId !== e.pointerId) return;
    const next = scrubbedValue(s.startValue, e.clientX - s.startX, e.shiftKey, min, max);
    if (next !== Number(value)) onChange(next);
  };

  const onScrubEnd = (e: PointerEvent<HTMLSpanElement>) => {
    if (scrub.current?.pointerId !== e.pointerId) return;
    scrub.current = null;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  const onDoubleClick = () => {
    scrub.current = null;
    onReset();
  };

  return (
    <div
      className={compact ? `${styles.numberField} ${styles.compactField}` : styles.numberField}
      data-compact={compact ? 'true' : undefined}
    >
      {prefix !== undefined && (
        <span
          className={styles.scrubHandle}
          title={scrubHint}
          aria-hidden="true"
          onPointerDown={onScrubDown}
          onPointerMove={onScrubMove}
          onPointerUp={onScrubEnd}
          onPointerCancel={onScrubEnd}
          onDoubleClick={onDoubleClick}
        >
          {prefix}
        </span>
      )}
      <input
        id={id}
        type="number"
        step="any"
        aria-label={axisLabel}
        className={styles.numberInput}
        value={draft}
        disabled={disabled}
        title={disabled ? disabledHint : undefined}
        onChange={(e) => {
          dirty.current = true;
          setDraft(e.target.value);
        }}
        onKeyDown={onKeyDown}
        onBlur={commitDraft}
      />
    </div>
  );
}
