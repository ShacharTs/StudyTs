import { addObject, useCanvasStore, pxToMm, type SceneObject } from '@canvasStore';
import { requestTextEdit } from '../objectViews/textEditRequest';
import { findConnectableObjectAt } from '../connectors/connectorBinding';

const DEFAULT_LINE_LENGTH_MM = 40;

// Positive box for a drawn line; flipX/flipY remember a right-to-left or bottom-to-top drag. A near-zero drag becomes a default-length flat line.
function lineBox(sx: number, sy: number, ex: number, ey: number) {
  const dx = ex - sx;
  const dy = ey - sy;
  if (Math.hypot(dx, dy) < 1) return { x: sx, y: sy, w: DEFAULT_LINE_LENGTH_MM, h: 0, flips: {} };
  return { x: Math.min(sx, ex), y: Math.min(sy, ey), w: Math.abs(dx), h: Math.abs(dy), flips: { flipX: dx < 0, flipY: dy < 0 } };
}

export function spawnAtPoint(
  pageId: string,
  tool: 'text' | 'shape',
  xMm: number,
  yMm: number,
  textProps?: Record<string, unknown>
): void {
  const obj =
    tool === 'text'
      ? addObject('text', { x: xMm, y: yMm, ...(textProps ? { props: textProps } : {}) }, pageId)
      : addObject('shape', { x: xMm, y: yMm, props: { shape: 'rect' } }, pageId);

  if (tool === 'text' && !textProps?.text) requestTextEdit(obj.id);
  useCanvasStore.getState().select([obj.id]);
  useCanvasStore.getState().setActiveTool('pointer');
}

export function startLineDraw(
  pageId: string,
  startXMm: number,
  startYMm: number,
  pageEl: HTMLElement,
  zoom: number
): void {
  let endXMm = startXMm;
  let endYMm = startYMm;

  const state = useCanvasStore.getState();
  const page = state.doc.pages.find((p) => p.id === pageId);
  const sourceObj = page
    ? findConnectableObjectAt(state.doc.objects, page.objects, startXMm, startYMm)
    : undefined;

  const onMove = (e: PointerEvent) => {
    const rect = pageEl.getBoundingClientRect();
    endXMm = pxToMm(e.clientX - rect.left, zoom);
    endYMm = pxToMm(e.clientY - rect.top, zoom);
  };

  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    const obj = addDrawnLine(pageId, sourceObj, { x: startXMm, y: startYMm }, { x: endXMm, y: endYMm });
    useCanvasStore.getState().select([obj.id]);
    useCanvasStore.getState().setActiveTool('pointer');
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
}

type MmPoint = { x: number; y: number };

// Shape under the release point; a click on the start shape with no drag is not a loop back onto it.
function releaseTarget(pageId: string, sourceObj: SceneObject | undefined, end: MmPoint, isClick: boolean): SceneObject | undefined {
  const state = useCanvasStore.getState();
  const page = state.doc.pages.find((p) => p.id === pageId);
  const hit = page ? findConnectableObjectAt(state.doc.objects, page.objects, end.x, end.y) : undefined;
  return isClick && hit?.id === sourceObj?.id ? undefined : hit;
}

// One end of a drawn edge: its shape, or the page point it was drawn at.
function edgeEnd(end: 'Source' | 'Target', obj: SceneObject | undefined, at: MmPoint): Record<string, unknown> {
  const idKey = end === 'Source' ? 'sourceId' : 'targetId';
  return obj ? { [idKey]: obj.id } : { [idKey]: '', [`free${end}X`]: at.x, [`free${end}Y`]: at.y };
}

// A free line, or an edge when either end is on a shape; an edge's free end stays where it was drawn.
function addDrawnLine(pageId: string, sourceObj: SceneObject | undefined, start: MmPoint, released: MmPoint): SceneObject {
  const isClick = Math.hypot(released.x - start.x, released.y - start.y) < 1;
  const targetObj = releaseTarget(pageId, sourceObj, released, isClick);
  const end = isClick && sourceObj ? { x: start.x + DEFAULT_LINE_LENGTH_MM, y: start.y } : released;
  const { x, y, w, h, flips } = lineBox(start.x, start.y, end.x, end.y);
  if (!sourceObj && !targetObj) return addObject('line', { x, y, w, h, props: flips }, pageId);
  const props = {
    ...edgeEnd('Source', sourceObj, start),
    ...edgeEnd('Target', targetObj, end),
    directed: true,
    stroke: 'var(--text-1)',
    strokeWidth: 0.5,
  };
  return addObject('edge', { x, y, w, h, props }, pageId);
}
