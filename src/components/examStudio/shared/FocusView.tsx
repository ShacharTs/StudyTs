/** A window over the whole page for one job at a time. What is behind it cannot be reached, and Escape closes it. */
import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import css from './session.module.css';

export function FocusView({ label, wide = false, onClose, children }: { label: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const view = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = view.current;
    const opener = document.activeElement as HTMLElement | null;
    const behind = [...document.body.children].filter((child) => child !== node && !child.hasAttribute('inert'));
    behind.forEach((child) => child.setAttribute('inert', ''));
    node?.focus();
    return () => {
      behind.forEach((child) => child.removeAttribute('inert'));
      opener?.focus?.();
    };
  }, []);
  return createPortal(
    <div
      ref={view}
      className={css.focus}
      role="dialog"
      aria-modal="true"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={(event) => {
        // A dialog opened from here is drawn elsewhere but still reports its keys here; its Escape is its own.
        if (event.key === 'Escape' && !event.defaultPrevented && view.current?.contains(event.target as Node)) onClose();
      }}
    >
      <div className={wide ? css.pageWide : css.page}>{children}</div>
    </div>,
    document.body,
  );
}
