import styles from './BoundEdgeSelection.module.css';
import { useCanvasStore, type SceneObject } from '@canvasStore';
import { usePortDrag } from './usePortDrag';
import { localAnchorsOf } from '../shapeEngine/objectOutline';

const R = 1.1;

function dotRadius(w: number, h: number): number {
  return Math.max(0.5, Math.min(R, Math.min(w, h) * 0.1));
}

/**
 * Connection dots centred exactly on the shape's real outline (one per engine anchor), so a dot shows where the
 * connector will touch the shape. The selection's resize handles are painted above them and still win a press.
 */
export function PortDots({ obj, pageId, show }: { obj: SceneObject; pageId: string; show: boolean }) {
  const draftEdge = useCanvasStore((s) => s.draftEdge);
  const startDrag = usePortDrag(obj.id, pageId);
  if (!show) return null;

  const targeted = draftEdge?.targetId === obj.id ? draftEdge.targetPort : null;
  const r = dotRadius(obj.w, obj.h);

  return (
    <svg
      className={`${styles.portSvg} print-hide`}
      width="100%"
      height="100%"
      viewBox={`0 0 ${obj.w} ${obj.h}`}
      preserveAspectRatio="none"
    >
      {localAnchorsOf(obj).map((anchor) => {
        const cx = anchor.x;
        const cy = anchor.y;
        const hot = targeted === anchor.id;
        return (
          <g key={anchor.id}>
            <circle
              cx={cx}
              cy={cy}
              r={hot ? r * 1.4 : r}
              fill={hot ? '#22c55e' : '#4f46e5'}
              stroke="#ffffff"
              strokeWidth={Math.min(0.4, r * 0.3)}
              className={styles.ring}
            />
            <circle
              cx={cx}
              cy={cy}
              r={r * 2}
              fill="transparent"
              className={styles.hit}
              onPointerDown={startDrag(anchor.id)}
            />
          </g>
        );
      })}
    </svg>
  );
}
