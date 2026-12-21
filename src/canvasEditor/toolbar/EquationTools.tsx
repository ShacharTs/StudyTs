import { useRef, useState } from 'react';
import { ChevronDown, Ellipsis, Sigma } from 'lucide-react';
import { useTranslation } from '@i18n';
import { Button } from '../../components/designNext/ui/Button';
import { IconButton } from '../../components/designNext/ui/IconButton';
import { insertFormula, insertMath } from './equationInsert';
import { RibbonPopover } from '../tabs/RibbonPopover';
import { STRUCTURE_GROUPS, type StructureEntry } from '../tabs/equationData';
import { EquationTemplateGallery } from '../tabs/EquationTemplateGallery';
import { TEMPLATE_GALLERIES, toInsertLatex } from '../tabs/equationTemplates';
import styles from './CanvasToolbar.module.css';

// The toolbar shows the structures used most; the rest sit behind More structures.
const SHOWN = new Set(['fraction', 'script', 'radical', 'integral', 'largeOperator', 'bracket', 'matrix']);

// Figma Mode=Equation dropdown: the name and a chevron; opens that structure's template gallery.
function StructureButton({ entry, onPicked }: { entry: StructureEntry; onPicked?: () => void }) {
  const { val } = useTranslation();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  const name = val({ key: `canvasBlocks.ribbon.equation.structures.${entry.id}` });
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={styles.structure}
        aria-expanded={open}
        aria-haspopup="true"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setOpen((o) => !o)}
      >
        <span>{name}</span>
        <ChevronDown className={styles.chevron} aria-hidden="true" />
      </button>
      <RibbonPopover anchorRef={ref} open={open} onClose={() => setOpen(false)} label={name} role="group">
        <EquationTemplateGallery
          sections={TEMPLATE_GALLERIES[entry.id] ?? []}
          onPick={(template) => {
            insertMath(toInsertLatex(template));
            setOpen(false);
            onPicked?.();
          }}
        />
      </RibbonPopover>
    </>
  );
}

/** Figma CanvasToolbar Mode=Equation: Insert formula, the structure galleries, More structures. */
export function EquationTools() {
  const { val } = useTranslation();
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const moreLabel = val({ key: 'canvasBlocks.toolbar.moreStructures' });
  return (
    <>
      <Button id="insert-equation" variant="primary" size="sm" icon={Sigma} onMouseDown={(e) => e.preventDefault()} onClick={insertFormula}>
        {val({ key: 'canvasBlocks.toolbar.insertFormula' })}
      </Button>
      <span className={styles.divider} aria-hidden="true" />
      {STRUCTURE_GROUPS.filter((e) => SHOWN.has(e.id)).map((entry) => <StructureButton key={entry.id} entry={entry} />)}
      <span className={styles.divider} aria-hidden="true" />
      <IconButton ref={moreRef} icon={Ellipsis} label={moreLabel} aria-expanded={moreOpen} onClick={() => setMoreOpen((o) => !o)} />
      <RibbonPopover anchorRef={moreRef} open={moreOpen} onClose={() => setMoreOpen(false)} label={moreLabel} role="group" className={styles.moreStructures}>
        {STRUCTURE_GROUPS.filter((e) => !SHOWN.has(e.id)).map((entry) => (
          <StructureButton key={entry.id} entry={entry} onPicked={() => setMoreOpen(false)} />
        ))}
      </RibbonPopover>
    </>
  );
}
