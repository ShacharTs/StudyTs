import { validateBlock, validateBlockReferences, validateCommonBlockFields } from './validateBlocks';
import { sceneBlocks } from '../../canvasBlocks/sceneBlocks';

type Loose = Record<string, unknown>;

// Kinds the canvas editor writes into a saved scene that the AI may not insert (sceneDocConverter's
// objectToCanvasBlock), and editor shapes ("rounded", "ellipse"…) outside the AI's shape list.
// validateBlock rejects them by design, but a stored lecture holds them and must stay editable.
export const EDITOR_BLOCK_KINDS: ReadonlySet<string> = new Set(['edge', 'line', 'node', 'umlClass', 'shape']);

function isStoredEditorBlock(raw: unknown): boolean {
  const b = raw as Loose;
  return (
    Boolean(b) && typeof b === 'object' && typeof b.id === 'string' && EDITOR_BLOCK_KINDS.has(b.kind as string) &&
    [b.x, b.y, b.width, b.height].every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

// One block of a saved scene: the AI's full check, or for an editor-written kind only id, kind and numeric geometry.
export function validateStoredBlock(raw: unknown, index: number, nodes?: unknown): string | null {
  const error = validateBlock(raw, index, nodes);
  if (!error || !isStoredEditorBlock(raw)) return error;
  return validateCommonBlockFields(raw as Loose, index);
}

// A page may hold its own orientation and margin (mm); both are optional and written only when not the scene's.
const PAGE_FIELD_RULES: ReadonlyArray<[string, (v: unknown) => boolean, string]> = [
  ['id', (v) => typeof v === 'string', 'a string'],
  ['orientation', (v) => v === 'portrait' || v === 'landscape', '"portrait" or "landscape"'],
  ['margin', (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0, 'a non-negative number of millimetres'],
];

function validateStoredPage(page: unknown, index: number): string | null {
  if (!page || typeof page !== 'object') return `Page ${index} is not an object`;
  const p = page as Loose;
  const bad = PAGE_FIELD_RULES.find(([key, ok]) => p[key] !== undefined && !ok(p[key]));
  return bad ? `Page ${index}: "${bad[0]}" must be ${bad[2]}` : null;
}

interface StoredScene {
  blocks?: unknown;
  pages?: unknown;
  nodes?: unknown;
}

function blockList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

// Checks a whole saved scene, as a save, an MCP patch or an import leaves it. A scene with pages keeps its blocks
// in its pages (a flat list next to them is an old stale copy and is ignored), see sceneBlocks.ts.
export function validateStoredScene(scene: StoredScene): string | null {
  const pages = blockList(scene.pages) as Loose[];
  for (const [i, page] of pages.entries()) {
    const pageError = validateStoredPage(page, i);
    if (pageError) return pageError;
  }
  const saved = sceneBlocks(scene);
  for (const [i, raw] of saved.entries()) {
    const error = validateStoredBlock(raw, i, scene.nodes);
    if (error) return error;
  }
  return validateBlockReferences(saved, scene.nodes);
}
