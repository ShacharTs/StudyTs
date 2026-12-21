import { useCanvasStore, pageStack, patchObject, setProp, reorderOne, type SceneObject, type EditorState } from '@canvasStore';
import styles from './LayersPanel.module.css';
import { useState } from 'react';
import { ArrowRight, Boxes, ChevronDown, ChevronUp, Circle, Eye, EyeOff, Image as ImageIcon, Lock, Minus, Shapes, Sigma, Square, Table, Type, Unlock, type LucideIcon } from 'lucide-react';
import { useTranslation } from '@i18n';

function labelOf(o: SceneObject, val: (input?: unknown) => string): string {
  return (o.props.name as string) || val({ key: `canvasBlocks.objectTypes.${o.type}` });
}

// Figma B Layers tab: each row starts with an icon for the object type.
const TYPE_ICONS: Record<string, LucideIcon> = {
  text: Type,
  table: Table,
  shape: Square,
  node: Circle,
  edge: ArrowRight,
  line: Minus,
  formula: Sigma,
  image: ImageIcon,
  'uml-class': Boxes,
};

const rowClass = (selected: boolean, hidden?: boolean): string =>
  [styles.row, selected && styles.selected, hidden && styles.hiddenRow].filter(Boolean).join(' ');

// A locked row keeps its lock visible; an unlocked one shows it on hover or focus only.
function LockToggle({ obj, label }: { obj: SceneObject; label: string }) {
  return (
    <button
      className={`${styles.icon} ${obj.locked ? styles.on : styles.hoverOnly}`}
      title={label}
      aria-label={label}
      aria-pressed={Boolean(obj.locked)}
      onClick={() => patchObject(obj.id, { locked: !obj.locked }, 'Toggle lock')}
    >
      {obj.locked ? <Lock size={14} /> : <Unlock size={14} />}
    </button>
  );
}

function HideToggle({ obj, label }: { obj: SceneObject; label: string }) {
  return (
    <button className={styles.icon} title={label} aria-label={label} onClick={() => patchObject(obj.id, { hidden: !obj.hidden }, 'Toggle hide')}>
      {obj.hidden ? <EyeOff size={14} /> : <Eye size={14} />}
    </button>
  );
}

export function LayerRow({ obj, selected }: { obj: SceneObject; selected: boolean }) {
  const [editing, setEditing] = useState(false);
  const { val } = useTranslation();
  const TypeIcon = TYPE_ICONS[obj.type] ?? Shapes;

  const commitRename = (value: string) => {
    setProp(obj.id, 'name', value, 'Rename layer');
    setEditing(false);
  };

  return (
    <div className={rowClass(selected, obj.hidden)}>
      <TypeIcon size={14} className={styles.typeIcon} aria-hidden="true" />
      {editing ? (
        <input
          className={styles.rename}
          aria-label={val({ key: 'canvasBlocks.layers.rename' })}
          autoFocus
          defaultValue={labelOf(obj, val)}
          onBlur={(e) => commitRename(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
        />
      ) : (
        <span
          className={styles.name}
          onClick={() => useCanvasStore.getState().select([obj.id])}
          onDoubleClick={() => setEditing(true)}
        >
          {labelOf(obj, val)}
        </span>
      )}
      {/* Order and lock show on hover or focus; a locked row keeps its lock visible so the state is never hidden. */}
      <span className={styles.hoverActions}>
        <button
          className={styles.icon}
          title={val({ key: 'canvasBlocks.layers.bringForward' })}
          aria-label={val({ key: 'canvasBlocks.layers.bringForward' })}
          onClick={() => reorderOne(obj.id, 'up')}
        >
          <ChevronUp size={14} />
        </button>
        <button
          className={styles.icon}
          title={val({ key: 'canvasBlocks.layers.sendBackward' })}
          aria-label={val({ key: 'canvasBlocks.layers.sendBackward' })}
          onClick={() => reorderOne(obj.id, 'down')}
        >
          <ChevronDown size={14} />
        </button>
      </span>
      <LockToggle obj={obj} label={val({ key: 'canvasBlocks.layers.lockUnlock' })} />
      <HideToggle obj={obj} label={val({ key: 'canvasBlocks.layers.showHide' })} />
    </div>
  );
}

// A string that changes only when the layer list would look different (members, layer, page order, name, hidden, locked).
function layersKey(s: EditorState): string {
  const page = s.doc.pages.find((p) => p.id === s.currentPageId);
  if (!page) return '';
  return page.objects
    .map((id) => s.doc.objects[id])
    .filter((o): o is SceneObject => Boolean(o))
    .map((o) => [o.id, o.type, o.zIndex, o.hidden ? 1 : 0, o.locked ? 1 : 0, String(o.props.name ?? '')].join('\u0001'))
    .join('\u0002');
}

export function LayersPanel() {
  const { val } = useTranslation();
  // Subscribe only to what a row shows (order, name, hidden, locked); a drag or text edit leaves this key equal, so no re-render.
  useCanvasStore(layersKey);
  const selectedIds = useCanvasStore((s) => s.selectedIds);

  // Topmost first: higher layer, then later in the page list.
  const rows = pageStack().reverse();

  return (
    <div className={styles.panel}>
      {rows.length === 0 ? (
        <p className={styles.empty}>{val({ key: 'canvasBlocks.layers.empty' })}</p>
      ) : (
        <div className={styles.list}>
          {rows.map((o) => (
            <LayerRow key={o.id} obj={o} selected={selectedIds.includes(o.id)} />
          ))}
        </div>
      )}
    </div>
  );
}
