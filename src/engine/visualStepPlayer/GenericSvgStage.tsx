import type { RefObject } from 'react';
import { boxCenter, elementBox } from '@core/visualBuilder/builderGeometry';
import type { VisualElementSpec } from './visualSpec';
import { renderStageElement } from './renderStageElement';
import type { VisualSpec } from './visualSpec';
import styles from './GenericSvgStage.module.css';

interface GenericSvgStageProps {
  spec: VisualSpec;
  svgRef: RefObject<SVGSVGElement>;
}

export function GenericSvgStage({ spec, svgRef }: GenericSvgStageProps) {
  const owners = new Set(spec.elements.filter((element) => !element.builder?.link).map((element) => element.builder?.parent));
  const centers = new Map(spec.elements.filter((element) => owners.has(element.id)).map((element) => [element.id, boxCenter(elementBox(element))]));
  const withPivot = (element: VisualElementSpec): VisualElementSpec => {
    const owner = element.builder?.link ? element.id : element.builder?.parent ?? element.id;
    const center = centers.get(owner);
    if (!center) return element;
    return {
      ...element,
      style: { transformBox: 'view-box', transformOrigin: `${center.x}px ${center.y}px`, ...element.style },
    };
  };
  return (
    <svg ref={svgRef} data-visual-id="stage" className={styles.stage} viewBox={spec.viewBox} role="img" aria-label={spec.id}>
      {spec.elements.map((element) => renderStageElement(withPivot(element)))}
    </svg>
  );
}
