import { createElement, type CSSProperties, type ReactNode } from 'react';
import { Latex } from '../latex/Latex';
import { VISUAL_ID_ATTRIBUTE } from './buildStepTimeline';
import type { VisualElementSpec } from './visualSpec';
import styles from './GenericSvgStage.module.css';

function elementChildren(element: VisualElementSpec): ReactNode {
  const text = element.content ?? '';
  if (element.kind === 'math' || element.kind === 'bubble') {
    const className = element.kind === 'bubble' ? styles.bubble : styles.math;
    return createElement('div', { className, dir: 'auto' }, createElement(Latex, { text }));
  }
  const children = element.children?.map((child) => renderStageElement(child)) ?? [];
  if (element.kind === 'text' || element.kind === 'tspan') return [text, ...children];
  return children.length > 0 ? children : undefined;
}

// One spec element as an SVG node. `extra` props (event handlers, pointer-events) are used by the builder canvas.
export function renderStageElement(element: VisualElementSpec, extra?: Record<string, unknown>): ReactNode {
  const props = {
    key: element.id,
    ...element.attrs,
    [VISUAL_ID_ATTRIBUTE]: element.id,
    style: element.kind === 'math' || element.kind === 'bubble'
      ? {
          fontSize: (element.attrs.fontSize as string | number | undefined) ?? (element.kind === 'math' ? 'var(--label-size, 1.15rem)' : 'var(--fs-md)'),
          color: 'inherit',
          ...element.style,
        } as CSSProperties
      : element.style as CSSProperties | undefined,
    ...extra,
  };
  const tag = element.kind === 'math' || element.kind === 'bubble' ? 'foreignObject' : element.kind;
  return createElement(tag, props, elementChildren(element));
}
