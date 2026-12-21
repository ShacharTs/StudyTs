/** One editor scene object as the converter produces it (millimetres, defaults filled in). */
export interface ConvertedSceneObject {
  id: string;
  type: 'shape' | 'node' | 'edge' | 'line' | 'formula' | 'image' | 'text' | 'uml-class' | 'table';
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  zIndex: number;
  locked: boolean;
  hidden: boolean;
  anchorId: string | null;
  groupId: string | null;
  props: Record<string, unknown>;
}


const PX_TO_MM = 25.4 / 96;

export function toMm(px: unknown, fallback: number): number {
  const num = typeof px === 'number' && Number.isFinite(px) ? px : fallback;
  return Math.round(num * PX_TO_MM * 10) / 10;
}


// Fields every editor object has. A block stores one only when it is not the default, so a lecture that never
// used them keeps its file byte for byte.
type CommonFields = Pick<ConvertedSceneObject, 'rotation' | 'locked' | 'hidden' | 'groupId' | 'anchorId'>;

export const COMMON_BLOCK_KEYS: ReadonlyArray<keyof CommonFields> = ['rotation', 'locked', 'hidden', 'groupId', 'anchorId'];

const nonEmptyString = (v: unknown): boolean => typeof v === 'string' && v.length > 0;

// When a stored value counts as set; anything else keeps the converter's default.
const IS_SET: Record<keyof CommonFields, (v: unknown) => boolean> = {
  rotation: (v) => typeof v === 'number' && Number.isFinite(v) && v !== 0,
  locked: (v) => v === true,
  hidden: (v) => v === true,
  groupId: nonEmptyString,
  anchorId: nonEmptyString,
};

// The common fields a stored block sets; anything missing or malformed keeps the converter's default.
export function readCommonFields(block: Record<string, unknown>): Partial<CommonFields> {
  return Object.fromEntries(COMMON_BLOCK_KEYS.filter((key) => IS_SET[key](block[key])).map((key) => [key, block[key]]));
}

// The common fields of an editor object that a block must store: only the non-default ones.
export function writeCommonFields(obj: Partial<CommonFields>): Partial<CommonFields> {
  return readCommonFields(obj as Record<string, unknown>);
}

// Keys that place a block, not part of an editor object's props.
const BLOCK_FRAME_KEYS: ReadonlySet<string> = new Set(['id', 'kind', 'x', 'y', 'width', 'height', ...COMMON_BLOCK_KEYS]);

// Editor-only kinds (shape, node, edge, line, UML class) store the editor's props as the block's own keys; this reads
// them back as written. `skip` names stored keys that are not props (aliases read by the caller).
export function storedProps(block: Record<string, unknown>, skip: readonly string[] = []): Record<string, unknown> {
  return Object.fromEntries(Object.entries(block).filter(([key]) => !BLOCK_FRAME_KEYS.has(key) && !skip.includes(key)));
}
