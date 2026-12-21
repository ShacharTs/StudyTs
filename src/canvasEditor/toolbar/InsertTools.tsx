import { Image as ImageIcon, Shapes, Sigma } from 'lucide-react';
import { addObject } from '@canvasStore';
import { useTranslation } from '@i18n';
import { IconButton } from '../../components/designNext/ui/IconButton';
import { Menu } from '../../components/designNext/ui/Menu';
import { importImage } from '../interaction/importImage';
import { TableSizePicker } from '../tabs/TableSizePicker';
import { insertFormula } from './equationInsert';

const SHAPES = ['rect', 'rounded', 'ellipse', 'diamond', 'triangle'] as const;

/** Insert cluster of Mode=Text: shape, picture, table, equation. */
export function InsertTools() {
  const { val } = useTranslation();
  const t = (key: string) => val({ key: `canvasBlocks.ribbon.insert.${key}` });
  return (
    <>
      <Menu
        label={t('shapes.title')}
        icon={Shapes}
        align="start"
        items={[
          ...SHAPES.map((shape) => ({ label: t(`shape.${shape}`), onSelect: () => { addObject('shape', { props: { shape } }); } })),
          { label: t('shape.line'), onSelect: () => { addObject('line', { w: 40, h: 0 }); } },
          { label: t('shape.node'), onSelect: () => { addObject('node'); } },
        ]}
      />
      <IconButton icon={ImageIcon} label={t('pictures.title')} onClick={importImage} />
      <TableSizePicker />
      <IconButton icon={Sigma} label={t('equation.title')} onMouseDown={(e) => e.preventDefault()} onClick={insertFormula} />
    </>
  );
}
