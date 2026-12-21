import { useObject, useIsSelected, useCanvasStore, groupMembers, OVERLAY_LAYER, pxToMm, type SceneObject } from '@canvasStore';
import { startLineDraw } from '../interaction/drawTools';
import { useObjectDrag } from '../interaction/useObjectDrag';
import { SelectionBox } from './SelectionBox';
import { PortDots } from '../connectors/PortDots';
import { startInteriorArrow } from '../connectors/usePortDrag';
import { useHoverIntent } from './useHoverIntent';
import { unboundLinePad } from '../connectors/connectorGeometry';
import { useBoundEdgeGeometry, placeholderWrapperStyle } from '../connectors/useBoundEdgeGeometry';
import { useContextMenu } from '../contextMenu/contextMenuStore';
import styles from './SelectionBox.module.css';
import { ShapeView } from '../objectViews/ShapeView';
import { StateNodeView } from '../objectViews/StateNodeView';
import { ConnectorView } from '../connectors/ConnectorView';
import { FormulaView } from '../objectViews/FormulaView';
import { ImageView } from '../objectViews/ImageView';
import { TextView } from '../objectViews/TextView';
import { UmlClassView } from '../objectViews/UmlClassView';
import { TableView } from '../objectViews/TableView';

interface ContentOpts {
  onEdgeContextMenu?: (e: React.MouseEvent) => void;
}

const CONTENT_BY_TYPE: Partial<Record<SceneObject['type'], (obj: SceneObject, opts: ContentOpts) => React.ReactNode>> = {
  shape: (obj) => <ShapeView obj={obj} />,
  node: (obj) => <StateNodeView obj={obj} />,
  line: (obj, opts) => <ConnectorView obj={obj} onContextMenu={opts.onEdgeContextMenu} />,
  edge: (obj, opts) => <ConnectorView obj={obj} onContextMenu={opts.onEdgeContextMenu} />,
  formula: (obj) => <FormulaView obj={obj} />,
  image: (obj) => <ImageView obj={obj} />,
  text: (obj) => <TextView obj={obj} />,
  'uml-class': (obj) => <UmlClassView obj={obj} />,
  table: (obj) => <TableView obj={obj} />,
};

function renderObjectContent(obj: SceneObject, opts: ContentOpts = {}): React.ReactNode {
  const renderer = CONTENT_BY_TYPE[obj.type];
  return renderer ? renderer(obj, opts) : obj.type;
}

interface CanvasObjectFrameProps {
  objectId: string;
  pageId: string;
}

// Shift or Ctrl click: add the object's group to the selection, or take it out when all of it is already selected.
function toggleGroupSelection(objectId: string): void {
  const s = useCanvasStore.getState();
  const members = groupMembers(objectId);
  const allSelected = members.every((id) => s.selectedIds.includes(id));
  s.select(allSelected ? s.selectedIds.filter((id) => !members.includes(id)) : [...new Set([...s.selectedIds, ...members])]);
}

// True for the text fields an object view shows while it is being edited.
// With the Line tool, a press on an object starts a line there (bound to it when it is a shape) instead of dragging it.
function startLineOnObject(pageId: string, e: React.PointerEvent): boolean {
  const pageEl = (e.currentTarget as HTMLElement).closest<HTMLElement>('[data-page-id]');
  if (!pageEl) return false;
  e.stopPropagation();
  const rect = pageEl.getBoundingClientRect();
  const { zoom } = useCanvasStore.getState().viewport;
  startLineDraw(pageId, pxToMm(e.clientX - rect.left, zoom), pxToMm(e.clientY - rect.top, zoom), pageEl, zoom);
  return true;
}

function isEditableTarget(target: EventTarget): boolean {
  return target instanceof Element && target.closest('textarea, input, [contenteditable="true"]') !== null;
}

export function CanvasObjectFrame({ objectId, pageId }: CanvasObjectFrameProps) {
  const obj = useObject(objectId);
  const selected = useIsSelected(objectId);
  const startDrag = useObjectDrag(objectId, pageId);
  const boundEdgeBox = useBoundEdgeGeometry(obj);
  const isBoundEdge = boundEdgeBox !== null;
  const { hovered, handlers } = useHoverIntent();

  if (!obj || obj.hidden) return null;

  const canConnect = obj.type === 'node' || obj.type === 'shape';
  const pad = unboundLinePad(obj);
  const box = boundEdgeBox ?? { minX: obj.x - pad.x, minY: obj.y - pad.y, boxW: obj.w + 2 * pad.x, boxH: obj.h + 2 * pad.y };

  // Alt-drag from inside a shape starts an arrow there; Shift, Ctrl or Cmd toggles the group in a multi-selection.
  const pressWithModifier = (e: React.PointerEvent): boolean => {
    if (useCanvasStore.getState().activeTool === 'line') return startLineOnObject(pageId, e);
    if (e.altKey && canConnect && startInteriorArrow(objectId, pageId, e)) return true;
    if (!(e.shiftKey || e.ctrlKey || e.metaKey)) return false;
    toggleGroupSelection(objectId);
    return true;
  };

  const onPointerDown = (e: React.PointerEvent) => {
    // A press inside a text field being edited is a text selection, not an object drag or a marquee.
    if (isEditableTarget(e.target)) {
      e.stopPropagation();
      return;
    }
    const s = useCanvasStore.getState();
    s.setCurrentPageId(pageId);
    const isAlreadySelected = s.selectedIds.includes(objectId);
    if (e.button === 0 && pressWithModifier(e)) return;
    // Any other press selects the object's group, unless it is already in the selection; only the main button drags.
    if (!isAlreadySelected) s.select(groupMembers(objectId));
    if (e.button === 0) startDrag(e);
  };

  const onContextMenu = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const s = useCanvasStore.getState();
    s.setCurrentPageId(pageId);
    if (!s.selectedIds.includes(objectId)) {
      s.select([objectId]);
    }
    useContextMenu.getState().open(e.clientX, e.clientY);
  };

  const content = renderObjectContent(obj, { onEdgeContextMenu: onContextMenu });

  const computedZIndex = selected ? OVERLAY_LAYER : obj.zIndex;

  return (
    <div
      className={styles.placeholder}
      data-object-id={obj.id}
      onPointerDown={isBoundEdge ? undefined : onPointerDown}
      onContextMenu={onContextMenu}
      {...handlers}
      style={placeholderWrapperStyle(box, isBoundEdge, obj, computedZIndex)}
    >
      {content}
      {canConnect ? <PortDots obj={obj} pageId={pageId} show={hovered} /> : null}
      {selected ? <SelectionBox id={obj.id} pageId={pageId} boundLine={boundEdgeBox} /> : null}
    </div>
  );
}
