import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import styles from './SidebarRail.module.css';
import { isTypingTarget } from '@core/shared/keyboardTargets';

export type RailEntry =
  | { kind: 'separator' }
  | {
      kind: 'button';
      key: string;
      label: string;
      icon: ReactNode;
      pressed: boolean;
      /** Key that activates this entry the same way its icon does (e.g. 'b'). */
      shortcut?: string;
      /** Without a flyout the click runs onClick; with one it toggles the flyout. */
      onClick?: () => void;
      flyout?: (close: () => void) => ReactNode;
    };

interface SidebarRailProps {
  /** Top to middle: the AI entry, the lectures entry, then page-specific entries. */
  items: RailEntry[];
  /** Pinned to the bottom of the rail, e.g. settings. */
  footerItems: RailEntry[];
  /** Reading mode hides the rail so the page is read without chrome. */
  hidden?: boolean;
}

type ButtonEntry = Extract<RailEntry, { kind: 'button' }>;

// A flyout entry toggles its flyout; an entry without one runs its action directly.
function activateEntry(entry: ButtonEntry, setOpenKey: (update: (current: string | null) => string | null) => void): void {
  if (entry.flyout) setOpenKey((current) => (current === entry.key ? null : entry.key));
  else entry.onClick?.();
}

/** Global left rail. One panel is open at a time; the icon toggles it, another icon swaps it, Esc closes it. */
export function SidebarRail({ items, footerItems, hidden = false }: SidebarRailProps) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  // Picking a lecture or a shape inside a panel does not close it: only the toggle or Esc does.
  const keepOpen = () => undefined;

  const activate = (entry: ButtonEntry) => activateEntry(entry, setOpenKey);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenKey(null);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
      const entry = [...items, ...footerItems].find((e): e is Extract<RailEntry, { kind: 'button' }> => e.kind === 'button' && e.shortcut === event.key);
      if (!entry) return;
      event.preventDefault();
      activateEntry(entry, setOpenKey);
    };
    // No outside-click close: a panel stays until its icon is toggled off or another icon swaps it.
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // Entries are rebuilt by the parent on each render, so the listeners follow them.
  }, [items, footerItems]);

  // The flyout opens below the ribbon band, never over it. Pages without a ribbon keep the CSS fallback.
  // Hooks stay above the early return below: hiding the rail (Reading mode) must not change the hook count.
  const [flyoutTop, setFlyoutTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    if (!openKey) return;
    const ribbon = document.getElementById('ribbon-bar');
    const root = rootRef.current;
    if (!ribbon || !root) {
      setFlyoutTop(null);
      return;
    }
    setFlyoutTop(Math.max(0, ribbon.getBoundingClientRect().bottom + 4 - root.getBoundingClientRect().top));
  }, [openKey]);

  if (hidden) return null;

  const renderEntries = (list: RailEntry[]) =>
    list.map((entry, index) =>
      entry.kind === 'separator' ? (
        <div key={`sep-${index}`} data-testid="rail-separator" className={styles.separator} role="separator" />
      ) : (
        <button
          key={entry.key}
          type="button"
          data-testid={`rail-${entry.key}`}
          className={styles.button}
          aria-label={entry.label}
          aria-expanded={entry.flyout ? openKey === entry.key : undefined}
          aria-pressed={entry.pressed}
          title={entry.label}
          onClick={() => activate(entry)}
        >
          {entry.icon}
          <span className={styles.caption}>{entry.label}</span>
        </button>
      ),
    );

  const openEntry = [...items, ...footerItems].find((e): e is Extract<RailEntry, { kind: 'button' }> => e.kind === 'button' && e.key === openKey && !!e.flyout);

  return (
    <div ref={rootRef} className={styles.railRoot}>
      <div className={styles.rail}>
        <div className={styles.group}>{renderEntries(items)}</div>
        <div className={styles.footer}>{renderEntries(footerItems)}</div>
      </div>
      {openEntry?.flyout && (
        <div className={styles.flyout} style={flyoutTop === null ? undefined : { insetBlockStart: flyoutTop }}>
          {openEntry.flyout(keepOpen)}
        </div>
      )}
    </div>
  );
}
