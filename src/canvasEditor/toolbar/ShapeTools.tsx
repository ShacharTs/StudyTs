import { useMemo } from 'react';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDownToLine,
  ArrowUpToLine,
  Copy,
  Group,
  PaintBucket,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  useCanvasStore,
  compositeCommand,
  patchObjectCommand,
  alignBottom,
  alignCenterH,
  alignLeft,
  alignMiddle,
  alignRight,
  alignTop,
  bringForward,
  duplicateSelection,
  groupSelection,
  removeObjects,
  sendBackward,
} from '@canvasStore';
import { useTranslation } from '@i18n';
import { val as textOf } from '../../i18n/localizedValue';
import { IconButton } from '../../components/designNext/ui/IconButton';
import { Menu } from '../../components/designNext/ui/Menu';
import { ColourPaletteButton } from '../tabs/ColourPaletteButton';
import { STANDARD_COLOURS } from '../tabs/paletteColours';
import { supportedKeys } from '../tabs/shapeGroupKeys';
import styles from './CanvasToolbar.module.css';

// One undo step across every selected object that supports the key; objects already holding the value are skipped.
function writeColour(key: 'fill' | 'stroke', label: string, value: string): void {
  const s = useCanvasStore.getState();
  const cmds = s.selectedIds.flatMap((id) => {
    const obj = s.doc.objects[id];
    if (!obj || obj.props[key] === value) return [];
    return [patchObjectCommand(id, { props: obj.props }, { props: { ...obj.props, [key]: value } }, label)];
  });
  if (cmds.length > 0) s.execute(compositeCommand(label, cmds));
}

const ALIGN = [
  { key: 'left', icon: AlignStartVertical, run: alignLeft },
  { key: 'center', icon: AlignCenterVertical, run: alignCenterH },
  { key: 'right', icon: AlignEndVertical, run: alignRight },
  { key: 'top', icon: AlignStartHorizontal, run: alignTop },
  { key: 'middle', icon: AlignCenterHorizontal, run: alignMiddle },
  { key: 'bottom', icon: AlignEndHorizontal, run: alignBottom },
];

/** Figma CanvasToolbar Mode=Shape: fill, outline, order, duplicate, group, align and delete. Width and opacity live in Properties. */
export function ShapeTools() {
  const { val } = useTranslation();
  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const objects = useCanvasStore((s) => s.doc.objects);
  const selected = useMemo(() => selectedIds.flatMap((id) => (objects[id] ? [objects[id]] : [])), [selectedIds, objects]);
  const supported = useMemo(() => supportedKeys(selected), [selected]);
  const first = selected[0];
  const shape = (key: string) => val({ key: `canvasBlocks.ribbon.home.shape.${key}` });
  const ribbon = (key: string) => val({ key: `canvasBlocks.ribbon.${key}` });
  const fill = (first?.props.fill as string | undefined) ?? null;
  const stroke = (first?.props.stroke as string | undefined) ?? null;

  return (
    <>
      <ColourPaletteButton
        name={shape('fill')}
        menuLabel={shape('fill')}
        kind="text"
        clearLabel={val({ key: 'canvasBlocks.ribbon.home.color.none' })}
        colours={STANDARD_COLOURS}
        current={fill === 'transparent' ? null : fill}
        icon={<PaintBucket className={styles.paletteIcon} aria-hidden="true" />}
        disabled={!supported.has('fill')}
        reason={shape('reason.needShape')}
        onPick={(hex) => writeColour('fill', textOf({ key: 'canvasBlocks.ribbon.home.shape.fill' }), hex ?? 'transparent')}
      />
      <ColourPaletteButton
        name={shape('outline')}
        menuLabel={shape('outline')}
        kind="text"
        clearLabel={val({ key: 'canvasBlocks.ribbon.home.color.none' })}
        colours={STANDARD_COLOURS}
        current={stroke === 'transparent' ? null : stroke}
        icon={<Pencil className={styles.paletteIcon} aria-hidden="true" />}
        disabled={!supported.has('stroke')}
        reason={shape('reason.needShape')}
        onPick={(hex) => writeColour('stroke', textOf({ key: 'canvasBlocks.ribbon.home.shape.outline' }), hex ?? 'transparent')}
      />
      <span className={styles.divider} aria-hidden="true" />
      <IconButton icon={ArrowUpToLine} label={ribbon('arrange.forward.title')} onClick={bringForward} />
      <IconButton icon={ArrowDownToLine} label={ribbon('arrange.back.title')} onClick={sendBackward} />
      <IconButton icon={Copy} label={ribbon('arrange.duplicate.title')} onClick={duplicateSelection} />
      <IconButton
        icon={Group}
        label={selected.length >= 2 ? ribbon('arrange.group.title') : ribbon('reason.needTwoToGroup')}
        disabled={selected.length < 2}
        onClick={groupSelection}
      />
      <Menu
        label={ribbon('groups.align')}
        icon={AlignStartVertical}
        align="start"
        items={ALIGN.map((a) => ({ label: ribbon(`align.${a.key}.label`), icon: a.icon, onSelect: a.run }))}
      />
      <span className={styles.divider} aria-hidden="true" />
      <IconButton icon={Trash2} label={val({ key: 'canvasBlocks.toolbar.delete' })} onClick={() => removeObjects(useCanvasStore.getState().selectedIds)} />
    </>
  );
}
