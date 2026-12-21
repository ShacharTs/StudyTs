import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import styles from './ColourPaletteButton.module.css';

// Only one ribbon popover may be open. A module-level slot is enough: the
// ribbon shows one tab at a time, so two open menus can only come from two
// different buttons, and the newer one should win.
interface Owner {
  close: () => void;
}
let activeOwner: Owner | null = null;

const EDGE_GAP = 4;

export interface RibbonPopoverProps {
  anchorRef: RefObject<HTMLElement | null>;
  open: boolean;
  onClose: () => void;
  label: string;
  role?: 'menu' | 'group';
  className?: string;
  children: ReactNode;
}

interface Placement {
  top: number;
  left: number;
  dir: string;
}

// The popover lives in body, outside the app root, so it reads the dir from the
// anchor. In RTL the menu's start edge is on the right, so it aligns to the
// anchor's right edge. Both sides are clamped so a wide menu stays on screen.
// The menu opens under the whole ribbon bar, not under its button, so it never covers the bar the
// user is still working in and stays fully visible.
function placeBelow(anchor: HTMLElement, popover: HTMLElement): Placement {
  const rect = anchor.getBoundingClientRect();
  const bar = anchor.closest<HTMLElement>('#ribbon-bar');
  const barBottom = bar ? bar.getBoundingClientRect().bottom : rect.bottom;
  const dir = anchor.closest('[dir]')?.getAttribute('dir') === 'rtl' ? 'rtl' : 'ltr';
  const width = popover.offsetWidth;
  const start = dir === 'rtl' ? rect.right - width : rect.left;
  const maxLeft = window.innerWidth - width - EDGE_GAP;
  return {
    top: barBottom + EDGE_GAP,
    left: Math.max(EDGE_GAP, Math.min(start, maxLeft)),
    dir,
  };
}

/**
 * A floating menu for a ribbon button. It is portalled to body and fixed, so
 * the ribbon's overflow and backdrop filter cannot clip it, and it takes no
 * space in the ribbon layout. The anchor is excluded from outside-close so its
 * own click can toggle the menu.
 */
export function RibbonPopover({ anchorRef, open, onClose, label, role = 'menu', className, children }: RibbonPopoverProps) {
  const popoverRef = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const onCloseRef = useRef(onClose);
  const ownerRef = useRef<Owner>({ close: () => onCloseRef.current() });

  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });

  // Layout effect so the first paint already sits under the button, with no jump.
  useLayoutEffect(() => {
    if (!open) return;
    const reposition = () => {
      if (anchorRef.current && popoverRef.current) setPlacement(placeBelow(anchorRef.current, popoverRef.current));
    };
    reposition();
    window.addEventListener('resize', reposition);
    return () => window.removeEventListener('resize', reposition);
  }, [open, anchorRef]);

  useEffect(() => {
    if (!open) return;
    const owner = ownerRef.current;
    activeOwner?.close();
    activeOwner = owner;

    const isInside = (node: Node) =>
      !!popoverRef.current?.contains(node) || !!anchorRef.current?.contains(node);
    const onPointerDown = (event: PointerEvent) => {
      if (!isInside(event.target as Node)) onCloseRef.current();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onCloseRef.current();
    };
    // Tab moving onto another control closes the menu. A focus loss to no
    // element (a click on blank menu space) is ignored so the menu stays open.
    const onFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget as Node | null;
      if (next && !isInside(next)) onCloseRef.current();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('focusout', onFocusOut);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('focusout', onFocusOut);
      if (activeOwner === owner) activeOwner = null;
    };
  }, [open, anchorRef]);

  if (!open) return null;

  return createPortal(
    <div
      ref={popoverRef}
      role={role}
      aria-label={label}
      dir={placement?.dir}
      className={className ? `${styles.popover} ${className}` : styles.popover}
      style={{ top: placement?.top ?? 0, left: placement?.left ?? 0 }}
    >
      {children}
    </div>,
    document.body,
  );
}
