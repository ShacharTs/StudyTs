import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { computedColorToHex, toColorInputValue } from '../objectViews/themeColors';
import { useTranslation } from '@i18n';
import styles from './ColorField.module.css';

const HEX_PATTERN = /^#[0-9a-f]{6}$/i;

interface ColorFieldProps {
  id: string;
  value: string | undefined;
  onPick: (hex: string) => void;
  clear?: ReactNode;
}

/** Pause after the last drag step before the colour is saved; the picker fires an event per pixel of drag. */
export const COLOR_COMMIT_DELAY_MS = 300;

// Collapses a burst of picks into one call: the last value is sent after a pause, or at once on flush
// (picker closed, focus left, unmount), so a drag across the colour area is one change, not hundreds.
function useDebouncedPick(onPick: (hex: string) => void, delay = COLOR_COMMIT_DELAY_MS) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<string | null>(null);
  const latest = useRef(onPick);
  useEffect(() => {
    latest.current = onPick;
  });

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (pending.current !== null) {
      const hex = pending.current;
      pending.current = null;
      latest.current(hex);
    }
  };
  const schedule = (hex: string) => {
    pending.current = hex;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(flush, delay);
  };
  // A pending colour must not be lost when the panel unmounts mid-drag.
  useEffect(() => flush, []);
  return { schedule, flush };
}

// A theme token (var(--ac-18)) has no hex of its own, and the picker showed it as #000000. Reads the colour the
// browser computes for it where the field sits, so the swatch and hex match what the object really shows.
function useShownHex(value: string | undefined, host: RefObject<HTMLElement | null>): string {
  const literal = toColorInputValue(value);
  const [resolved, setResolved] = useState<string | null>(null);
  useLayoutEffect(() => {
    const el = host.current;
    if (!el || !value || HEX_PATTERN.test(value) || !value.startsWith('var(')) return setResolved(null);
    const probe = document.createElement('span');
    probe.style.color = value;
    el.appendChild(probe);
    setResolved(computedColorToHex(getComputedStyle(probe).color));
    probe.remove();
  }, [value, host]);
  return resolved ?? literal;
}

/** Swatch plus hex text box; both report through the same pick handler. */
export function ColorField({ id, value, onPick, clear }: ColorFieldProps) {
  const { val } = useTranslation();
  // No colour (a text box without a background) has no hex; showing the picker's #000000 read as black.
  const none = value === 'transparent' || value === 'none';
  const host = useRef<HTMLSpanElement>(null);
  const hex = useShownHex(value, host);
  const { schedule, flush } = useDebouncedPick(onPick);
  // The swatch follows the drag at once; only the save waits for the pause.
  const [live, setLive] = useState<string | null>(null);
  const shown = live ?? hex;
  return (
    <span ref={host} className={styles.colorField}>
      <input
        id={id}
        type="color"
        value={shown}
        aria-label={val({ key: 'canvasBlocks.properties.swatch' })}
        onChange={(e) => {
          setLive(e.target.value);
          schedule(e.target.value);
        }}
        onBlur={() => {
          flush();
          setLive(null);
        }}
        className={none && !live ? `${styles.swatch} ${styles.swatchNone}` : styles.swatch}
      />
      <HexInput key={none && !live ? 'none' : shown} hex={none && !live ? '' : shown} onPick={(next) => { setLive(null); onPick(next); }} />
      {clear}
    </span>
  );
}

interface HexInputProps {
  hex: string;
  onPick: (hex: string) => void;
}

// Keyed by the applied colour, so an outside change resets the draft without an effect.
function HexInput({ hex, onPick }: HexInputProps) {
  const { val } = useTranslation();
  const [draft, setDraft] = useState(hex);
  const commit = () => {
    if (HEX_PATTERN.test(draft)) onPick(draft);
    else setDraft(hex);
  };
  return (
    <input
      type="text"
      className={styles.hexInput}
      value={draft}
      maxLength={7}
      placeholder={hex ? undefined : val({ key: 'canvasBlocks.properties.noColor' })}
      aria-label={val({ key: 'canvasBlocks.properties.hex' })}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
    />
  );
}
