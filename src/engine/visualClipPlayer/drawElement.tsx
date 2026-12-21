import '../latex/katexEager';
import { createElement, type CSSProperties } from 'react';
import { CLIP_ELEMENT_KINDS, type VisualElementSpec } from '@core/types/visualSpec';
import { Latex } from '../latex';
import textStyles from './ElementText.module.css';

// Words on the stage: a label (math) is plain text or a formula, a bubble is a card. Both are typeset by Latex inside a
// foreignObject that has the element's box, as the lesson player always drew them.
function drawWords(element: VisualElementSpec) {
  const className = element.kind === 'bubble' ? textStyles.bubble : textStyles.math;
  return createElement('foreignObject', { ...element.attrs, style: element.style as CSSProperties | undefined }, createElement('div', { className, dir: 'auto' }, createElement(Latex, { text: element.content ?? '' })));
}

// An effect overlay (a travel token, a trace, a flow) starts hidden and undrawn. Those starting values belong to its group,
// which the player animates; left on the shape they would override the group, so the token and the trace never showed.
const GROUP_OWNED = new Set(['opacity', 'strokeDashoffset']);
const shapeStyle = (element: VisualElementSpec): CSSProperties | undefined => {
  if (!element.builder?.overlay || !element.style) return element.style as CSSProperties | undefined;
  return Object.fromEntries(Object.entries(element.style).filter(([key]) => !GROUP_OWNED.has(key))) as CSSProperties;
};

const SHAPE_KINDS = new Set<string>(CLIP_ELEMENT_KINDS);

// Draws one element's shape from its kind and attributes.
export function drawElement(element: VisualElementSpec) {
  const style = shapeStyle(element);
  if (element.kind === 'text') {
    return <text {...(element.attrs as Record<string, number | string>)} style={style}>{element.content ?? ''}</text>;
  }
  if (element.kind === 'math' || element.kind === 'bubble') return drawWords(element);
  if (SHAPE_KINDS.has(element.kind)) return createElement(element.kind, { ...element.attrs, style });
  return null;
}
