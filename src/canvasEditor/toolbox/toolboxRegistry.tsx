import type { ToolboxCategory } from './toolboxTypes';
import { SHAPE_DEFINITIONS } from '../shapeEngine/shapeDefinitions';
import { spawnItem } from './spawnItem';
import { BasicShapesCategory } from './categories/basicShapes';
import { AutomataGraphCategory } from './categories/automataGraph';
import { UmlDiagramsCategory } from './categories/umlDiagrams';
import { SystemDesignCategory, NetworkCategory } from './categories/presetCategories';
import type { PaletteChip, PaletteItem } from './paletteModel';
import { translateCanvasBlocks } from '../../i18n/canvasBlocks/translateCanvasBlocks';
import { DEFAULT_LANGUAGE } from '../../core/shared/languageDefaults';

// Generic palette icon for shapes that do not bring their own.
const shapeGlyph = (
  <svg width="24" height="24" viewBox="0 0 24 24">
    <rect x="4" y="6" width="16" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

export const TOOLBOX_CATEGORIES: ToolboxCategory[] = [
  BasicShapesCategory,
  AutomataGraphCategory,
  UmlDiagramsCategory,
  SystemDesignCategory,
  NetworkCategory,
];

// Filter chip each category feeds (basic shapes only appear under "All").
const CATEGORY_CHIP: Record<string, PaletteChip> = {
  'automata-graph': 'automata',
  'uml-diagrams': 'uml',
  'system-design': 'system',
  network: 'network',
  'custom-shapes': 'uml',
};

/**
 * Every palette entry flattened, with its category and chip attached (what search and the chips work on).
 * Labels are resolved here so search matches the text the user sees in the current language.
 */
export function getPaletteItems(lang: string = DEFAULT_LANGUAGE): PaletteItem[] {
  return getToolboxCategories().flatMap((cat) =>
    cat.items.map((item) => ({
      ...item,
      label: item.labelKey ? translateCanvasBlocks(item.labelKey, lang) : item.label ?? '',
      categoryId: cat.id,
      categoryTitle: cat.titleKey ? translateCanvasBlocks(cat.titleKey, lang) : cat.title ?? '',
      chip: item.chip ?? CATEGORY_CHIP[cat.id],
    }))
  );
}

/** Built-in categories plus a "Custom Shapes" category generated from every registered custom definition. */
export function getToolboxCategories(): ToolboxCategory[] {
  const custom = Object.values(SHAPE_DEFINITIONS).filter((d) => d.category === 'custom');
  if (custom.length === 0) return TOOLBOX_CATEGORIES;
  return [
    ...TOOLBOX_CATEGORIES,
    {
      id: 'custom-shapes',
      titleKey: 'toolbox.categories.custom',
      items: custom.map((d) => ({
        id: `shape-def-${d.id}`,
        label: d.name,
        icon: shapeGlyph,
        onSelect: (pageId: string) =>
          spawnItem(pageId, 'shape', { shape: d.id }, { w: d.defaultDimensions.width, h: d.defaultDimensions.height }),
      })),
    },
  ];
}
