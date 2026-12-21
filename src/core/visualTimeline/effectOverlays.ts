import { flattenPath } from '../geometry/pathSegments';
import type { ClipVisualElementSpec as VisualElementSpec } from '../types/visualSpec';

// What an effect draws on top of its object instead of changing the object itself, so the arrow stays as it was drawn
// and the effect shows only while it plays: a stream of dashes, a zigzag spark, a trace that lights the arrow from end to
// end, or a token that rides it from one node to the next.
export type OverlayKind = 'flow' | 'spark' | 'trace' | 'travel';

const FLOW_COLOUR = 'var(--viz-cyan)';
const TRACE_COLOUR = 'var(--viz-orange)';
const TOKEN_RADIUS = 9;

// The shaft of an arrow or line as a plain polyline (its head, a second line in the path, is left out).
export function shaftPath(element: VisualElementSpec): string | null {
  const [shaft] = flattenPath(String(element.attrs.d ?? ''));
  if (!shaft) return null;
  return shaft.map((point, index) => `${index === 0 ? 'M' : 'L'} ${Math.round(point.x * 10) / 10} ${Math.round(point.y * 10) / 10}`).join(' ');
}

const line = (d: string, style: Record<string, number | string>, attrs: Record<string, number | string> = {}): Pick<VisualElementSpec, 'kind' | 'attrs' | 'style'> => ({
  kind: 'path',
  attrs: { d, fill: 'none', ...attrs },
  style: { fill: 'none', strokeLinecap: 'round', opacity: 0, ...style },
});

// The overlay element for an effect on an arrow, hidden (opacity 0) until the effect's own motions show it.
export function overlayElement(kind: OverlayKind, owner: VisualElementSpec, id: string, group: string): VisualElementSpec | null {
  const d = shaftPath(owner);
  if (!d) return null;
  const start = d.split(' ');
  const body = (() => {
    if (kind === 'flow') return line(d, { stroke: FLOW_COLOUR, strokeWidth: 6, strokeDasharray: '12 10' });
    if (kind === 'spark') return line(d, { stroke: 'var(--viz-yellow)', strokeWidth: 5, strokeDasharray: '3 7' });
    if (kind === 'trace') return line(d, { stroke: TRACE_COLOUR, strokeWidth: 5, strokeDasharray: 1, strokeDashoffset: 1 }, { pathLength: 1 });
    return { kind: 'circle' as const, attrs: { cx: Number(start[1]), cy: Number(start[2]), r: TOKEN_RADIUS }, style: { fill: TRACE_COLOUR, stroke: 'var(--text-primary)', strokeWidth: 2, opacity: 0 } };
  })();
  return { id, ...body, builder: { parent: owner.id, overlay: group, name: kind }, timing: { ...owner.timing } };
}

// An overlay copies its arrow's shape when the effect is added. When a node moves, the arrow is routed again and its
// overlays follow, or a trace stayed lit where the arrow used to be.
export function followOwners(elements: VisualElementSpec[]): VisualElementSpec[] {
  if (!elements.some((element) => element.builder?.overlay)) return elements;
  const byId = new Map(elements.map((element) => [element.id, element]));
  return elements.map((element) => {
    const owner = element.builder?.overlay && element.builder.parent ? byId.get(element.builder.parent) : undefined;
    const d = owner && shaftPath(owner);
    if (!d) return element;
    if (element.kind === 'path') return element.attrs.d === d ? element : { ...element, attrs: { ...element.attrs, d } };
    const [, x, y] = d.split(' ');
    return { ...element, attrs: { ...element.attrs, cx: Number(x), cy: Number(y) } };
  });
}
