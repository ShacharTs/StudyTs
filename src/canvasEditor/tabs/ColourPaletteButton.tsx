import { useRef, useState, type ReactNode } from 'react';
import { RibbonPopover } from './RibbonPopover';
import type { PaletteColour } from './paletteColours';
import styles from './ColourPaletteButton.module.css';

export interface ColourPaletteButtonProps {
  name: string;
  menuLabel: string;
  // Text swatches show an "A" in the colour on the paper; highlight swatches show the tint over the paper.
  kind: 'text' | 'highlight';
  // The first cell: clears the colour (No colour for highlight, Automatic for text).
  clearLabel: string;
  colours: PaletteColour[];
  current: string | null;
  icon: ReactNode;
  pressed?: boolean;
  disabled: boolean;
  reason: string;
  onPick: (hex: string | null) => void;
}

/** A ribbon button with a colour bar under its glyph, and a palette popover that picks the colour. */
export function ColourPaletteButton({ name, menuLabel, kind, clearLabel, colours, current, icon, pressed, disabled, reason, onPick }: ColourPaletteButtonProps) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement>(null);
  const pick = (hex: string | null) => {
    setOpen(false);
    onPick(hex);
  };

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        className={styles.trigger}
        aria-label={name}
        aria-pressed={pressed}
        aria-expanded={open}
        disabled={disabled}
        title={disabled ? reason : name}
        onClick={() => setOpen((o) => !o)}
      >
        {icon}
        <span
          className={`${styles.bar} ${current ? '' : styles.barNone}`}
          data-colour={current ?? 'none'}
          style={current ? { background: kind === 'highlight' ? `var(--highlight-${current})` : current } : undefined}
          aria-hidden="true"
        />
      </button>
      <RibbonPopover anchorRef={anchorRef} open={open} onClose={() => setOpen(false)} label={menuLabel} role="group">
        <div className={styles.grid}>
          {kind === 'text' ? (
            <button
              type="button"
              className={`${styles.cell} ${styles.cellText} ${styles.cellAuto} ${current === null ? styles.cellPicked : ''}`}
              aria-label={clearLabel}
              aria-pressed={current === null}
              title={clearLabel}
              onClick={() => pick(null)}
            >
              A
            </button>
          ) : (
            <button
              type="button"
              className={`${styles.cell} ${styles.cellClear} ${current === null ? styles.cellPicked : ''}`}
              aria-label={clearLabel}
              aria-pressed={current === null}
              title={clearLabel}
              onClick={() => pick(null)}
            />
          )}
          {colours.map((c) => (
            <button
              key={c.value}
              type="button"
              className={`${styles.cell} ${kind === 'text' ? styles.cellText : ''} ${current === c.value ? styles.cellPicked : ''}`}
              style={kind === 'text'
                ? { color: c.value }
                : { background: `linear-gradient(var(--highlight-${c.value}), var(--highlight-${c.value})), var(--paper-bg)` }}
              data-colour={c.value}
              aria-label={c.name}
              aria-pressed={current === c.value}
              title={c.name}
              onClick={() => pick(c.value)}
            >
              {kind === 'text' ? 'A' : null}
            </button>
          ))}
        </div>
      </RibbonPopover>
    </>
  );
}
