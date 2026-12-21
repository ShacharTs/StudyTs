import type { ReactNode } from 'react';
import { Boxes, Shapes, SlidersHorizontal, Workflow } from 'lucide-react';
import type { RailEntry } from '../shell/SidebarRail';
import { Toolbox } from '../../../canvasEditor/toolbox/Toolbox';
export interface CanvasRailInput {
  shapes: string;
  automata: string;
  uml: string;
  inspector: string;
  inspectorOpen: boolean;
  onToggleInspector: () => void;
}

/** Page icons for the canvas: one per palette group, each opening its Toolbox, then the Inspector toggle (Figma B rail). */
export function buildCanvasRailItems(input: CanvasRailInput): RailEntry[] {
  const group = (key: string, label: string, icon: ReactNode, categoryIds: string[]): RailEntry => ({
    kind: 'button',
    key,
    label,
    icon,
    pressed: false,
    // The palette limited to one shape group. Only the insert button closes it (as the palette did before the rail);
    // the category headers and search keep the flyout open.
    flyout: (close) => (
      <div onClickCapture={(event) => { if ((event.target as HTMLElement).closest('[data-toolbox-insert]')) close(); }}>
        <Toolbox categoryIds={categoryIds} />
      </div>
    ),
  });
  const inspector: RailEntry = {
    kind: 'button',
    key: 'inspector',
    label: input.inspector,
    icon: <SlidersHorizontal aria-hidden="true" />,
    pressed: input.inspectorOpen,
    onClick: input.onToggleInspector,
  };
  return [
    group('shapes', input.shapes, <Shapes aria-hidden="true" />, ['basic-shapes']),
    group('automata', input.automata, <Workflow aria-hidden="true" />, ['automata-graph']),
    group('uml', input.uml, <Boxes aria-hidden="true" />, ['uml-diagrams']),
    inspector,
  ];
}
