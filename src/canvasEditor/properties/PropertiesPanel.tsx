import { useState, type ReactNode } from 'react';
import { Circle } from 'lucide-react';
import { useCanvasStore, patchObject, createObject, type SceneObject } from '@canvasStore';
import { useTranslation } from '@i18n';
import { SCHEMAS, BOUND_EDGE_SCHEMA, type FieldSpec } from './schemas';
import { isBoundEdgeObject } from '../connectors/useBoundEdgeGeometry';
import { TYPE_ICONS } from './typeIcons';
import { AlignLeft, AlignCenter, AlignRight } from 'lucide-react';
import { readValue, writeValue, fieldDefault, initialValue } from './fieldCommit';
import { NumberScrubField } from './NumberScrubField';
import { ColorField } from './ColorField';
import { NoColorButton, STICKY_BG_HEX } from './fieldControls';
import { PropertySection } from './PropertySection';
import { readJsonPref, writeJsonPref } from '@core/shared/prefs';
import { STORAGE_KEYS } from '@core/shared/storageKeys';
import styles from './PropertiesPanel.module.css';
import { Checkbox } from '@components/designNext/ui/Checkbox';

type SectionId = 'layout' | 'text' | 'shape' | 'appearance' | 'advanced';
type SectionState = Record<SectionId, boolean>;

// Advanced starts folded: lock, rotation and layer are rarely needed on every selection.
const DEFAULT_SECTIONS: SectionState = { layout: true, text: true, shape: true, appearance: true, advanced: false };

// A missing or corrupt value only loses the saved folds; the defaults apply.
const readSectionState = (): SectionState => ({ ...DEFAULT_SECTIONS, ...readJsonPref<Partial<SectionState>>(STORAGE_KEYS.canvasPropertiesSections, {}) });
const writeSectionState = (state: SectionState): void => writeJsonPref(STORAGE_KEYS.canvasPropertiesSections, state);

const LAYOUT_KEYS = ['x', 'y', 'w', 'h'];
const ADVANCED_KEYS = ['rotation', 'zIndex'];
const AXIS_KEY: Record<string, string> = {
  x: 'canvasBlocks.properties.axis.x',
  y: 'canvasBlocks.properties.axis.y',
  w: 'canvasBlocks.properties.axis.w',
  h: 'canvasBlocks.properties.axis.h',
};
const SEGMENT_MAX_OPTIONS = 3;

type NumberFieldSpec = Extract<FieldSpec, { kind: 'number' }>;

function schemaFor(obj: SceneObject): FieldSpec[] {
  return isBoundEdgeObject(obj) ? BOUND_EDGE_SCHEMA : (SCHEMAS[obj.type] ?? []);
}

// Content (the words on a shape, a text box, a formula or a UML class) is edited on the canvas by
// double-click, so the inspector keeps settings only. Textareas are always content in this schema.
function isContentField(f: FieldSpec): boolean {
  return f.kind === 'textarea' || f.key === 'label' || f.key === 'className';
}

// Fields every selected object has, with the first object's spec.
function sharedFields(objects: SceneObject[]): FieldSpec[] {
  const [first, ...rest] = objects;
  const restSchemas = rest.map(schemaFor);
  return schemaFor(first)
    .filter((f) => !isContentField(f))
    .filter((f) => restSchemas.every((schema) => schema.some((g) => g.key === f.key && g.kind === f.kind)));
}

function sectionOf(f: FieldSpec): SectionId | undefined {
  if (f.core && LAYOUT_KEYS.includes(f.key)) return 'layout';
  if (f.core && ADVANCED_KEYS.includes(f.key)) return 'advanced';
  switch (f.group) {
    case 'Text':
      return 'text';
    case 'General':
    case 'Behavior':
      return 'shape';
    case 'Appearance':
      return 'appearance';
    default:
      return undefined;
  }
}

// What every field control needs: the objects it writes to and the state of the shared box.
interface FieldProps {
  f: FieldSpec;
  id: string;
  label: string;
  objects: SceneObject[];
  current: unknown;
  layoutLocked: boolean;
  lockHint?: string;
}

// Every colour fill shows the short "Fill" label instead of the field's own wording.
const LABEL_KEY_OVERRIDE: Record<string, string> = { fill: 'canvasBlocks.fields.fill' };
const ALIGN_ICON = { left: AlignLeft, center: AlignCenter, right: AlignRight } as const;

function Row({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className={styles.row}>
      <label htmlFor={id} className={styles.label}>{label}</label>
      {children}
    </div>
  );
}

function NumberControl({ f, id, label, objects, current, layoutLocked, lockHint }: FieldProps) {
  const { val } = useTranslation();
  const first = objects[0];
  const commit = (value: unknown) => objects.forEach((o) => writeValue(o, f, value));
  const axis = AXIS_KEY[f.key];
  const isLayout = f.core === true && LAYOUT_KEYS.includes(f.key);
  const compact = f.key === 'fontSize';
  const field = (
    <NumberScrubField
      id={id}
      value={Number(current ?? 0)}
      axisLabel={axis ? val({ key: axis }) : label}
      prefix={axis ? val({ key: axis }) : undefined}
      min={(f as NumberFieldSpec).min}
      max={(f as NumberFieldSpec).max}
      compact={compact}
      disabled={isLayout && layoutLocked}
      disabledHint={isLayout ? lockHint : undefined}
      scrubHint={val({ key: 'canvasBlocks.properties.scrubHint' })}
      onChange={commit}
      onReset={() => commit(initialValue(first, f))}
    />
  );
  // Layout and compact fields carry their name in the handle or the aria label, so no row label is drawn.
  return isLayout || compact ? field : <Row id={id} label={label}>{field}</Row>;
}

function SegmentControl({ f, label, objects, current }: FieldProps) {
  const { val } = useTranslation();
  const commit = (value: unknown) => objects.forEach((o) => writeValue(o, f, value));
  if (f.kind !== 'select') return null;
  const iconOnly = f.key === 'align';
  return (
    <div role="group" aria-label={label} className={styles.segment}>
      {f.options.map((opt) => {
        const Icon = iconOnly ? ALIGN_ICON[opt as keyof typeof ALIGN_ICON] : undefined;
        const name = iconOnly ? val({ key: `canvasBlocks.properties.align.${opt}` }) : undefined;
        return (
          <button
            key={opt}
            type="button"
            className={styles.segmentButton}
            aria-label={name}
            title={name}
            aria-pressed={opt === String(current)}
            onClick={() => commit(opt)}
          >
            {Icon ? <Icon size={12} aria-hidden="true" /> : opt}
          </button>
        );
      })}
    </div>
  );
}

function SelectControl({ f, id, objects, current }: FieldProps) {
  if (f.kind !== 'select') return null;
  return (
    <select
      id={id}
      className={styles.well}
      value={String(current ?? '')}
      onChange={(e) => objects.forEach((o) => writeValue(o, f, e.target.value))}
    >
      {f.options.map((opt) => <option key={opt} value={opt}>{opt}</option>)}
    </select>
  );
}

function ColorControl({ f, id, objects, current }: FieldProps) {
  if (f.kind !== 'color') return null;
  const commit = (value: unknown) => objects.forEach((o) => writeValue(o, f, value));
  const unset = !current || current === 'transparent';
  const sticky = objects[0].props.variant === 'sticky' && f.key === 'fill' && unset;
  const shown = sticky ? STICKY_BG_HEX : String(current ?? f.default);
  const clear = f.allowNone ? (
    <NoColorButton disabled={!current || current === f.default} onClear={() => commit(f.default)} />
  ) : undefined;
  return <ColorField id={id} value={shown} onPick={(hex) => commit(hex)} clear={clear} />;
}

function TextControl({ f, id, objects, current }: FieldProps) {
  return (
    <input
      id={id}
      type="text"
      className={styles.well}
      value={String(current ?? '')}
      onChange={(e) => objects.forEach((o) => writeValue(o, f, e.target.value))}
    />
  );
}

function CheckControl({ f, id, label, objects, current }: FieldProps) {
  return (
    <label className={styles.checkRow}>
      <Checkbox
        id={id}
        value={current ? 'on' : 'off'}
        onChange={(checked) => objects.forEach((o) => writeValue(o, f, checked))}
      />
      <span>{label}</span>
    </label>
  );
}

// Picks the control for a field kind; each control applies its own value, so this stays a dispatch.
function FieldControl(props: FieldProps) {
  const { f, id, label } = props;
  switch (f.kind) {
    case 'number':
      return <NumberControl {...props} />;
    case 'checkbox':
      return <CheckControl {...props} />;
    case 'text':
      return <Row id={id} label={label}><TextControl {...props} /></Row>;
    case 'select':
      if (f.key === 'align') return <SegmentControl {...props} />;
      return (
        <Row id={id} label={label}>
          {f.options.length <= SEGMENT_MAX_OPTIONS ? <SegmentControl {...props} /> : <SelectControl {...props} />}
        </Row>
      );
    case 'color':
      return <Row id={id} label={label}><div className={styles.colorWrap}><ColorControl {...props} /></div></Row>;
    default:
      return null;
  }
}

function FieldRow(props: Omit<FieldProps, 'id' | 'label' | 'current'>) {
  const { val } = useTranslation();
  const first = props.objects[0];
  const f = props.f;
  const current = readValue(first, f) ?? fieldDefault(f);
  const id = `prop-${first.id}-${f.key}`;
  const labelKey = LABEL_KEY_OVERRIDE[f.key] ?? f.label;
  return <FieldControl {...props} id={id} label={val({ key: labelKey })} current={current} />;
}

function SelectionBody({ objects }: { objects: SceneObject[] }) {
  const { val } = useTranslation();
  const [first] = objects;
  const multi = objects.length > 1;
  const locked = objects.some((o) => o.locked);
  // A locked object cannot move from its numbers; several objects show a shared box that is read-only.
  const layoutLocked = locked || multi;
  const lockHint = locked ? val({ key: 'canvasBlocks.properties.lockedHint' }) : undefined;
  const [sections, setSections] = useState<SectionState>(readSectionState);
  const toggle = (id: SectionId) => {
    const next = { ...sections, [id]: !sections[id] };
    setSections(next);
    writeSectionState(next);
  };

  const fields = sharedFields(objects);
  const bySection = (id: SectionId) => fields.filter((f) => sectionOf(f) === id);
  const Icon = TYPE_ICONS[first.type] ?? Circle;
  const resetAll = () => objects.forEach((o) => patchObject(o.id, { props: createObject(o.type).props }, val({ key: 'canvasBlocks.properties.reset' })));
  const lockAll = (checked: boolean) => objects.forEach((o) => patchObject(o.id, { locked: checked }, val({ key: 'canvasBlocks.properties.lock' })));

  const rowFor = (f: FieldSpec) => (
    <FieldRow key={f.key} f={f} objects={objects} layoutLocked={layoutLocked} lockHint={lockHint} />
  );
  // Font size and align share one line in the Text section, as in the mock.
  const renderFields = (id: SectionId) => {
    const list = bySection(id);
    const size = list.find((f) => f.key === 'fontSize');
    const align = list.find((f) => f.key === 'align');
    // No align (tables, nodes): the font size gets a named row instead of a bare box.
    if (id === 'text' && size && !align) {
      const named = <div key="size" className={styles.row}><span className={styles.label}>{val({ key: size.label })}</span>{rowFor(size)}</div>;
      return [named, ...list.filter((f) => f !== size).map(rowFor)];
    }
    if (id !== 'text' || !size || !align) return list.map(rowFor);
    const rest = list.filter((f) => f !== size && f !== align);
    return [
      <div key="size-align" className={styles.pair}>{rowFor(size)}{rowFor(align)}</div>,
      ...rest.map(rowFor),
    ];
  };

  const sectionIds: SectionId[] = ['layout', 'text', 'shape', 'appearance'];
  return (
    <div className={styles.panel}>
      <div className={styles.header}>
        <Icon size={12} aria-hidden="true" className={styles.icon} />
        <span className={styles.title}>
          {multi
            ? <><span className={styles.count}>{objects.length}</span> <span>{val({ key: 'canvasBlocks.properties.selected' })}</span></>
            : val({ key: `canvasBlocks.objectTypes.${first.type}` })}
        </span>
        <button
          type="button"
          className={styles.resetBtn}
          title={val({ key: 'canvasBlocks.properties.resetTitle' })}
          onClick={resetAll}
        >
          {val({ key: 'canvasBlocks.properties.reset' })}
        </button>
      </div>
      {sectionIds.map((id) => {
        if (bySection(id).length === 0) return null;
        return (
          <PropertySection key={id} id={id} title={val({ key: `canvasBlocks.properties.sections.${id}` })} open={sections[id]} onToggle={() => toggle(id)}>
            <div className={id === 'layout' ? styles.layoutGrid : styles.fields}>{renderFields(id)}</div>
          </PropertySection>
        );
      })}
      <PropertySection id="advanced" title={val({ key: 'canvasBlocks.properties.sections.advanced' })} open={sections.advanced} onToggle={() => toggle('advanced')}>
        <div className={styles.fields}>
          {renderFields('advanced')}
          <label className={styles.checkRow}>
            <Checkbox
              value={objects.every((o) => o.locked) ? 'on' : 'off'}
              onChange={(checked) => lockAll(checked)}
            />
            <span>{val({ key: 'canvasBlocks.properties.lock' })}</span>
          </label>
        </div>
      </PropertySection>
    </div>
  );
}

export function PropertiesPanel() {
  const { val } = useTranslation();
  const selectedIds = useCanvasStore((s) => s.selectedIds);
  const objects = useCanvasStore((s) => s.doc.objects);
  const selected = selectedIds.map((id) => objects[id]).filter((o): o is SceneObject => o !== undefined);

  if (selected.length === 0) {
    return (
      <div className={styles.panel}>
        <div className={styles.empty}>{val({ key: 'canvasBlocks.properties.selectObject' })}</div>
      </div>
    );
  }
  return <SelectionBody objects={selected} />;
}
