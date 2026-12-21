import { useCanvasStore, type ToolKind } from '@canvasStore';
import {
  MousePointer,
  Hand,
  Type,
  Square,
  Minus,
  X,
} from 'lucide-react';
import { useTranslation } from '@i18n';
import styles from './BottomToolbar.module.css';

interface ToolItem {
  id: ToolKind;
  labelKey: string;
  icon: React.ReactNode;
}

const TOOLS: ToolItem[] = [
  { id: 'pointer', labelKey: 'canvasBlocks.toolbar.select', icon: <MousePointer size={16} /> },
  { id: 'hand', labelKey: 'canvasBlocks.toolbar.pan', icon: <Hand size={16} /> },
  { id: 'text', labelKey: 'canvasBlocks.toolbar.text', icon: <Type size={16} /> },
  { id: 'shape', labelKey: 'canvasBlocks.toolbar.shape', icon: <Square size={16} /> },
  { id: 'line', labelKey: 'canvasBlocks.toolbar.line', icon: <Minus size={16} /> },
];

export function BottomToolbar() {
  const activeTool = useCanvasStore((s) => s.activeTool);
  const setActiveTool = useCanvasStore((s) => s.setActiveTool);
  const { val } = useTranslation();

  return (
    <div className={`${styles.toolbar} print-hide`}>
      {TOOLS.map((t) => {
        const label = val({ key: t.labelKey });
        return (
          <button
            key={t.id}
            className={`${styles.toolBtn} ${activeTool === t.id ? styles.active : ''}`}
            onClick={() => setActiveTool(t.id)}
            title={label}
          >
            {t.icon}
            <span>{label}</span>
          </button>
        );
      })}
      <button
        className={styles.toolBtn}
        onClick={() => useCanvasStore.getState().clearSelection()}
        title={val({ key: 'canvasBlocks.toolbar.deselect' })}
      >
        <X size={16} />
        <span>{val({ key: 'canvasBlocks.toolbar.deselect' })}</span>
      </button>
    </div>
  );
}