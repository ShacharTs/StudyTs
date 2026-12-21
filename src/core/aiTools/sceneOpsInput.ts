// Shared AI tool layer: how an AI's scene ops are read and checked, for the app's apply_scene_ops and the MCP
// upsert_lecture patch alike. Pure (no fetch, no fs), so the renderer and the server both import it.
import type { CanvasBlock, SceneOp, ManualSceneOp } from '@core/types/canvasScene';
import { validateBlocks } from '@core/validation/blocks/validateBlocks';
import { normalizeSceneOps } from './normalizeSceneOps';

export type AiSceneOp = SceneOp | ManualSceneOp;

export const CONVERT_EXAMPLE =
  'To turn an existing block into another kind (text box to table) use one replaceBlock op: {"op":"replaceBlock","targetId":"<block id>","block":{"kind":"data","format":"table","columns":["A","B"],"rows":[["1","2"]]}} — it keeps the block position and size.';

// Whole-scene rewrites are for the user and the importer; an AI changes specific blocks.
const AI_FORBIDDEN_OPS = ['replaceScene', 'replaceBoxContent'];

// Models often send ops as a JSON string, a single op object, or a list; all three are read as a list.
export function readSceneOps(raw: unknown): AiSceneOp[] {
  let value = raw;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  if (Array.isArray(value)) return normalizeSceneOps(value);
  if (value && typeof value === 'object' && 'op' in value) return normalizeSceneOps([value]);
  return [];
}

function opProblem(op: AiSceneOp): string | null {
  const opName = (op as { op?: string })?.op ?? '';
  if (AI_FORBIDDEN_OPS.includes(opName)) return `Operation "${opName}" is not permitted via AI tooling`;
  if (opName !== 'insertBlock') return null;
  const block = (op as { block?: unknown }).block;
  if (!block || typeof block !== 'object') {
    return `insertBlock needs a "block" object with id, kind, x, y, width, height plus the fields of its kind. ${CONVERT_EXAMPLE}`;
  }
  const invalid = validateBlocks([block as CanvasBlock]);
  return invalid ? `Invalid block structure: ${invalid}` : null;
}

// The first reason these ops may not be applied for an AI, or null when they may.
export function aiSceneOpsProblem(ops: AiSceneOp[], field?: string): string | null {
  for (const [index, op] of ops.entries()) {
    const problem = opProblem(op);
    if (problem) return field ? `${field}[${index}]: ${problem}` : problem;
  }
  return null;
}
