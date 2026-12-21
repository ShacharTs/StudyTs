import { useObject, useCanvasStore, type SceneObject } from '@canvasStore';
import { freeLineSelection } from '../connectors/connectorGeometry';
import { useObjectResize, useObjectRotate } from '../interaction/useObjectTransform';
import { ConnectorSelection } from '../connectors/ConnectorSelection';
import type { ResizeHandle } from '../interaction/interactionGeometry';
import type { BoundEdgeLine } from '../connectors/useBoundEdgeGeometry';
import styles from './SelectionBox.module.css';

interface HandleSpec {
  h: ResizeHandle;
  top: string;
  left: string;
  cursor: string;
}

const HANDLES: HandleSpec[] = [
  { h: 'nw', top: '0', left: '0', cursor: 'nwse-resize' },
  { h: 'n', top: '0', left: '50%', cursor: 'ns-resize' },
  { h: 'ne', top: '0', left: '100%', cursor: 'nesw-resize' },
  { h: 'e', top: '50%', left: '100%', cursor: 'ew-resize' },
  { h: 'se', top: '100%', left: '100%', cursor: 'nwse-resize' },
  { h: 's', top: '100%', left: '50%', cursor: 'ns-resize' },
  { h: 'sw', top: '100%', left: '0', cursor: 'nesw-resize' },
  { h: 'w', top: '50%', left: '0', cursor: 'ew-resize' },
];

function ResizeHandleEl({
  id,
  pageId,
  spec,
  inverseZoom,
}: {
  id: string;
  pageId: string;
  spec: HandleSpec;
  inverseZoom: number;
}) {
  const onDown = useObjectResize(id, pageId, spec.h);
  return (
    <div
      className={styles.handle}
      style={{
        top: spec.top,
        left: spec.left,
        cursor: spec.cursor,
        transform: `scale(${inverseZoom})`,
      }}
      onPointerDown={onDown}
    />
  );
}

function RotateHandleEl({ id, inverseZoom }: { id: string; inverseZoom: number }) {
  const onDown = useObjectRotate(id);
  return (
    <div
      className={styles.rotate}
      title="Rotate (Shift = 15°)"
      onPointerDown={onDown}
      style={{ transform: `scale(${inverseZoom})` }}
    />
  );
}

const CORNER_HANDLES = new Set<ResizeHandle>(['nw', 'ne', 'se', 'sw']);
const SMALL_MM = 24;

// Circles and small boxes keep only the corner dots on the outer frame,
// so the edge-midpoint dots never pile up on the ring of a State node.
function handlesFor(obj: SceneObject): HandleSpec[] {
  const round = obj.type === 'node' || obj.props.shape === 'ellipse';
  const small = Math.min(obj.w, obj.h) < SMALL_MM;
  return round || small ? HANDLES.filter((s) => CORNER_HANDLES.has(s.h)) : HANDLES;
}

export function SelectionBox({
  id,
  pageId,
  boundLine,
}: {
  id: string;
  pageId: string;
  boundLine?: BoundEdgeLine | null;
}) {
  const obj = useObject(id);
  const zoom = useCanvasStore((s) => s.viewport.zoom);
  const inverseZoom = 1 / (zoom || 1);

  if (!obj) return null;
  if (boundLine) {
    return (
      <ConnectorSelection
        id={id}
        inverseZoom={inverseZoom}
        boundLine={boundLine}
        curvature={curvatureOf(obj)}
      />
    );
  }
  return <ObjectSelection obj={obj} pageId={pageId} inverseZoom={inverseZoom} />;
}

const curvatureOf = (obj: SceneObject) => (obj.props.curvature as number) || 0;

function ObjectSelection({ obj, pageId, inverseZoom }: { obj: SceneObject; pageId: string; inverseZoom: number }) {
  const { id } = obj;
  if (obj.type === 'line' || obj.type === 'edge') return <FreeLineSelection obj={obj} inverseZoom={inverseZoom} />;
  const handles = obj.locked ? [] : handlesFor(obj);

  return (
    <div className={`${styles.box} print-hide`} style={{ outlineWidth: `${inverseZoom}px` }}>
      {handles.map((spec) => (
        <ResizeHandleEl
          key={spec.h}
          id={id}
          pageId={pageId}
          spec={spec}
          inverseZoom={inverseZoom}
        />
      ))}
      {!obj.locked && <RotateHandleEl id={id} inverseZoom={inverseZoom} />}
    </div>
  );
}

// An unbound line is edited by its two ends (drag one onto a shape to attach it), its curve dot and the rotate knob.
function FreeLineSelection({ obj, inverseZoom }: { obj: SceneObject; inverseZoom: number }) {
  if (obj.locked) return <div className={`${styles.box} ${styles.boxLine} print-hide`} />;
  return (
    <>
      <ConnectorSelection id={obj.id} inverseZoom={inverseZoom} boundLine={freeLineSelection(obj)} curvature={curvatureOf(obj)} />
      <div className={`${styles.box} ${styles.boxLine} print-hide`}>
        <RotateHandleEl id={obj.id} inverseZoom={inverseZoom} />
      </div>
    </>
  );
}
