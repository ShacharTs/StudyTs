import type { CSSProperties } from 'react';
import { cssVariables } from '../../../core/theme/cssVariables';

const VIEWPORT_MARGIN = 8;
const TRIGGER_GAP = 4;
const MIN_MENU_HEIGHT = 80;

export interface MenuSize {
  width: number;
  height: number;
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

function horizontalLeft(rect: DOMRect, align: 'start' | 'end', rtl: boolean, width: number, vw: number): number {
  const alignLeft = (!rtl && align === 'start') || (rtl && align === 'end');
  const primary = alignLeft ? rect.left : rect.right - width;
  const flipped = alignLeft ? rect.right - width : rect.left;
  const maxLeft = Math.max(VIEWPORT_MARGIN, vw - width - VIEWPORT_MARGIN);
  const overflows = alignLeft ? primary + width > vw - VIEWPORT_MARGIN : primary < VIEWPORT_MARGIN;
  const candidate = overflows ? flipped : primary;
  return Math.round(clamp(candidate, VIEWPORT_MARGIN, maxLeft));
}

function verticalBounds(rect: DOMRect, height: number, vh: number): { top: number; maxHeight: number } {
  const belowTop = rect.bottom + TRIGGER_GAP;
  const spaceBelow = vh - belowTop - VIEWPORT_MARGIN;
  const spaceAbove = rect.top - TRIGGER_GAP - VIEWPORT_MARGIN;
  const flipUp = height > spaceBelow && spaceAbove > spaceBelow;
  if (flipUp) {
    const maxHeight = Math.max(MIN_MENU_HEIGHT, Math.round(spaceAbove));
    const shownHeight = Math.min(height, maxHeight);
    const top = Math.round(Math.max(VIEWPORT_MARGIN, rect.top - TRIGGER_GAP - shownHeight));
    return { top, maxHeight };
  }
  const top = Math.round(Math.max(VIEWPORT_MARGIN, belowTop));
  const maxHeight = Math.max(MIN_MENU_HEIGHT, Math.round(vh - top - VIEWPORT_MARGIN));
  return { top, maxHeight };
}

// Where a Menu opens: fixed to the window near its trigger. Without measured menu dimensions it aligns to the
// trigger's logical edge; once measured it flips/clamps horizontally and flips above when clipped at the bottom.
export function menuPlacement(trigger: HTMLElement, align: 'start' | 'end', menuSize?: MenuSize): CSSProperties {
  const rect = trigger.getBoundingClientRect();
  const rtl = getComputedStyle(trigger).direction === 'rtl';
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (!menuSize || (menuSize.width <= 0 && menuSize.height <= 0)) {
    const fromLeft = Math.round(rect.left);
    const fromRight = Math.round(vw - rect.right);
    const start = rtl ? fromRight : fromLeft;
    const end = rtl ? fromLeft : fromRight;
    return cssVariables({
      '--menu-top': `${Math.round(rect.bottom + TRIGGER_GAP)}px`,
      '--menu-start': align === 'start' ? `${start}px` : 'auto',
      '--menu-end': align === 'end' ? `${end}px` : 'auto',
    });
  }
  const left = horizontalLeft(rect, align, rtl, menuSize.width, vw);
  const startPx = rtl ? Math.round(vw - (left + menuSize.width)) : left;
  const { top, maxHeight } = verticalBounds(rect, menuSize.height, vh);
  return cssVariables({
    '--menu-top': `${top}px`,
    '--menu-start': `${startPx}px`,
    '--menu-end': 'auto',
    '--menu-max-height': `${maxHeight}px`,
  });
}
