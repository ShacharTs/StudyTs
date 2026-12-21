import { useCallback } from 'react';
import { isPrimaryPress } from '../interaction/isPrimaryPress';
import { useCanvasStore, patchObject, patchObjectCommand, type SceneObject, pxToMm } from '@canvasStore';
import { screenToPageMm } from '../viewport/pageViewport';
import { findConnectableObjectAt } from './connectorBinding';
import { resolveEndpoints, lineEndsOnPage, freeLineBox } from './connectorGeometry';

// The unit normal of a line or edge, the direction its curvature bends in. Bound ends follow their objects.
function lineNormal(obj: SceneObject, objects: Record<string, SceneObject>): { nx: number; ny: number } {
  const sourceObj = objects[(obj.props.sourceId as string) || ''];
  const targetObj = objects[(obj.props.targetId as string) || ''];
  const isBound = Boolean(sourceObj || targetObj);
  const { a, b } = resolveEndpoints(obj, isBound, sourceObj, targetObj);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  return { nx: -dy / len, ny: dx / len };
}

export function useLineCurveDrag(id: string) {
  return useCallback(
    (e: React.PointerEvent) => {
      if (!isPrimaryPress(e)) return;
      e.stopPropagation();
      const s = useCanvasStore.getState();
      const obj = s.doc.objects[id];
      if (!obj || (obj.type !== 'line' && obj.type !== 'edge')) return;

      const { nx, ny } = lineNormal(obj, s.doc.objects);

      const startClient = { x: e.clientX, y: e.clientY };
      const startCurvature = (obj.props.curvature as number) || 0;
      const zoom = s.viewport.zoom;

      const onMove = (ev: PointerEvent) => {
        const dxMm = pxToMm(ev.clientX - startClient.x, zoom);
        const dyMm = pxToMm(ev.clientY - startClient.y, zoom);
        const perpDelta = dxMm * nx + dyMm * ny;
        patchObject(
          id,
          {
            props: {
              ...obj.props,
              curvature: startCurvature + perpDelta,
            },
          },
          undefined
        );
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        patchObject(
          id,
          {
            props: {
              ...useCanvasStore.getState().doc.objects[id]?.props,
            },
          },
          'Curve line'
        );
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [id]
  );
}

export function reconcileFullyUnbound(obj: SceneObject): Record<string, unknown> | null {
  const stillBound = Boolean(obj.props.sourceId || obj.props.targetId);
  if (stillBound) return null;

  const start = { x: (obj.props.freeSourceX as number) ?? obj.x, y: (obj.props.freeSourceY as number) ?? obj.y + obj.h / 2 };
  const end = { x: (obj.props.freeTargetX as number) ?? obj.x + obj.w, y: (obj.props.freeTargetY as number) ?? obj.y + obj.h / 2 };
  const { flipX, flipY, ...box } = freeLineBox(start, end);

  return {
    ...box,
    rotation: 0,
    props: { ...obj.props, flipX, flipY, freeSourceX: undefined, freeSourceY: undefined, freeTargetX: undefined, freeTargetY: undefined },
  };
}

type EdgeEnd = 'source' | 'target';

const END_ID_KEY: Record<EdgeEnd, string> = { source: 'sourceId', target: 'targetId' };
const FREE_X_KEY: Record<EdgeEnd, string> = { source: 'freeSourceX', target: 'freeTargetX' };
const FREE_Y_KEY: Record<EdgeEnd, string> = { source: 'freeSourceY', target: 'freeTargetY' };
const OTHER_END: Record<EdgeEnd, EdgeEnd> = { source: 'target', target: 'source' };

// The other end stays where it is drawn now: a bound end keeps its shape, a free end is pinned at its page point.
function pinOtherEnd(obj: SceneObject, objects: Record<string, SceneObject>, end: EdgeEnd): Record<string, unknown> {
  const other = OTHER_END[end];
  const otherId = (obj.props[END_ID_KEY[other]] as string) || '';
  if (otherId && objects[otherId]) return {};
  const sourceObj = objects[(obj.props.sourceId as string) || ''];
  const targetObj = objects[(obj.props.targetId as string) || ''];
  const { a, b } = lineEndsOnPage(obj, sourceObj, targetObj);
  const at = other === 'source' ? a : b;
  return { [END_ID_KEY[other]]: '', [FREE_X_KEY[other]]: at.x, [FREE_Y_KEY[other]]: at.y };
}

/** Moves one end of a line or edge to a page point, or binds it to the shape under that point. */
export function moveLineEnd(
  obj: SceneObject,
  objects: Record<string, SceneObject>,
  end: EdgeEnd,
  at: { x: number; y: number },
  target: SceneObject | undefined
): Partial<SceneObject> {
  const next = {
    ...obj,
    rotation: 0,
    props: {
      ...obj.props,
      ...pinOtherEnd(obj, objects, end),
      [END_ID_KEY[end]]: target ? target.id : '',
      [FREE_X_KEY[end]]: target ? undefined : at.x,
      [FREE_Y_KEY[end]]: target ? undefined : at.y,
    },
  };
  return reconcileFullyUnbound(next) ?? { rotation: 0, props: next.props };
}

export function useEdgeEndpointDrag(edgeId: string, end: EdgeEnd) {
  return useCallback(
    (e: React.PointerEvent) => {
      if (!isPrimaryPress(e)) return;
      e.stopPropagation();
      const s = useCanvasStore.getState();
      const obj = s.doc.objects[edgeId];
      if (!obj || (obj.type !== 'line' && obj.type !== 'edge')) return;

      const page = s.doc.pages.find((p) => p.objects.includes(edgeId));
      if (!page) return;
      const before = { x: obj.x, y: obj.y, w: obj.w, h: obj.h, rotation: obj.rotation, props: obj.props };

      const onMove = (ev: PointerEvent) => {
        const st = useCanvasStore.getState();
        const mm = screenToPageMm(page.id, st.doc.pages, ev.clientX, ev.clientY);
        if (!mm) return;
        const target = findConnectableObjectAt(st.doc.objects, page.objects, mm.x, mm.y);
        const current = st.doc.objects[edgeId];
        if (!current) return;
        if (target && target.id === current.props[END_ID_KEY[end]]) return;
        st._api.patchRaw(edgeId, moveLineEnd(current, st.doc.objects, end, mm, target));
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        const finalObj = useCanvasStore.getState().doc.objects[edgeId];
        if (!finalObj) return;
        const { x, y, w, h, rotation, props } = finalObj;
        if (props === before.props) return;
        // Props patches merge, so Undo must name every key the drag added (as undefined) to take it off again.
        const added = Object.fromEntries(Object.keys(props).map((k) => [k, undefined]));
        const undoTo = { ...before, props: { ...added, ...before.props } };
        useCanvasStore.getState().commit(patchObjectCommand(edgeId, undoTo, { x, y, w, h, rotation, props }, 'Move edge endpoint'));
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [edgeId, end]
  );
}
