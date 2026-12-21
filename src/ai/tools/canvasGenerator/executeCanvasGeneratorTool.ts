import type { CanvasBlock, CanvasPage, ManualSceneOp } from '@core/types/canvasScene';
import { validateBlocks } from '@core/validation/blocks/validateBlocks';
import { buildDefaultCanvasScene, A4_CANVAS_BOUNDS } from './defaultCanvasScene';
import { announceSceneChanged } from '@core/canvasBlocks/sceneChangedEvent';
import { readSceneOps, aiSceneOpsProblem, CONVERT_EXAMPLE } from '@core/aiTools/sceneOpsInput';
import { executeGenerateUmlDiagram } from '../umlDiagram/executeGenerateUmlDiagram';
import { clampSize, type BlockRect, resolveNonOverlappingPosition } from '../../../core/geometry/blockPlacement';
import { errorMessage } from '@core/shared/valueHelpers';
import { sceneBlocks } from '@core/canvasBlocks/sceneBlocks';

function clampAndDeoverlapBlocks(blocks: CanvasBlock[]): CanvasBlock[] {
  const placed: BlockRect[] = [];
  return blocks.map((block) => {
    const size = clampSize(block as BlockRect, A4_CANVAS_BOUNDS);
    const sized: BlockRect = { x: block.x, y: block.y, ...size };
    const pos = resolveNonOverlappingPosition(sized, A4_CANVAS_BOUNDS, placed);
    const rect: BlockRect = { ...sized, ...pos };
    placed.push(rect);
    return { ...block, ...size, ...pos };
  });
}

const OPS_EXAMPLE = '{"sceneId":"<scene id>","ops":[{"op":"setField","targetId":"b1","fields":{"body":"new text"}}]}';

// Why the call cannot be sent as given (the message teaches the model the right shape), or null.
function applyOpsInputProblem(sceneId: unknown, ops: ReturnType<typeof readSceneOps>, args: Record<string, unknown>): string | null {
  if (!sceneId || typeof sceneId !== 'string') return `sceneId must be a string. Expected call shape: ${OPS_EXAMPLE}`;
  if (ops.length === 0) {
    return `ops must be a non-empty array of operations; you sent keys [${Object.keys(args).join(', ')}]. Expected call shape: ${OPS_EXAMPLE}. ${CONVERT_EXAMPLE} To build a whole new canvas use create_custom_canvas instead.`;
  }
  return aiSceneOpsProblem(ops);
}

async function executeApplySceneOps(
  args: Record<string, unknown>,
  fetchFn: typeof fetch
): Promise<{ success: boolean; data?: unknown; error?: string }> {
  const sceneId = args.sceneId as string;
  const ops = readSceneOps(args.ops ?? args.operations ?? args.operation);

  const inputProblem = applyOpsInputProblem(sceneId, ops, args);
  if (inputProblem) return { success: false, error: inputProblem };

  try {
    const res = await fetchFn('/api/canvas-editor/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sceneId, ops }),
    });

    if (!res.ok) {
      const resJson = await res.json().catch(() => ({}));
      return { success: false, error: resJson.error || `Canvas write returned HTTP ${res.status}` };
    }

    const resData = await res.json();
    return {
      success: true,
      data: {
        message: `Successfully applied ${ops.length} operations to scene ${sceneId}`,
        version: resData.version,
        updatedAt: resData.updatedAt,
      },
    };
  } catch (err) {
    return { success: false, error: errorMessage(err) };
  }
}

async function sendCustomCanvasSave(scene: { id?: string; pages?: CanvasPage[]; blocks?: CanvasBlock[] }, fetchFn: typeof fetch): Promise<{ success: boolean; data?: unknown; error?: string }> {
  const ops: ManualSceneOp[] = [];

  if (Array.isArray(scene.pages) && scene.pages.length > 0) {
    scene.pages.forEach((page: CanvasPage, pIdx: number) => {
      if (pIdx > 0) {
        ops.push({ op: 'addPage', name: page.name, id: page.id });
      }
      page.blocks.forEach((block: CanvasBlock) => {
        ops.push({ op: 'insertBlock', block, pageId: page.id });
      });
    });
  } else if (Array.isArray(scene.blocks)) {
    scene.blocks.forEach((block: CanvasBlock) => {
      ops.push({ op: 'insertBlock', block });
    });
  }

  const res = await fetchFn('/api/canvas-editor/save', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sceneId: scene.id, ops, pages: scene.pages }),
  });

  if (!res.ok) {
    const resJson = await res.json().catch(() => ({}));
    return { success: false, error: resJson.error || `Canvas write returned HTTP ${res.status}` };
  }

  return {
    success: true,
    data: {
      message: `Saved ${sceneBlocks(scene).length} interactive canvas blocks to ${scene.id}/scene.ts on disk.`,
      scene,
    },
  };
}

// Validates the supplied blocks/pages and clamps page blocks in place. Returns an error message, or null when fine.
function prepareCustomCanvasInput(blocks: CanvasBlock[] | undefined, pages: CanvasPage[] | undefined): string | null {
  const blockError = blocks && blocks.length > 0 ? validateBlocks(blocks) : null;
  if (blockError) return `Invalid blocks: ${blockError}`;

  for (const page of pages ?? []) {
    const pageError = prepareCustomPage(page);
    if (pageError) return pageError;
  }
  return null;
}

function prepareCustomPage(page: CanvasPage): string | null {
  if (!Array.isArray(page.blocks) || page.blocks.length === 0) return null;
  const pageError = validateBlocks(page.blocks);
  if (pageError) return `Invalid blocks on page ${page.name || page.id}: ${pageError}`;
  page.blocks = clampAndDeoverlapBlocks(page.blocks);
  return null;
}

function customCanvasIdentity(args: Record<string, unknown>) {
  return {
    sceneId: (args.sceneId as string) || `scene-${Date.now()}`,
    title: (args.title as string | Record<string, string | undefined>) || 'New Scene',
    engineType: (args.engineType as string) || 'multimodal',
  };
}

async function executeCreateCustomCanvas(
  args: Record<string, unknown>,
  fetchFn: typeof fetch
): Promise<{ success: boolean; data?: unknown; error?: string }> {
  const { sceneId, title, engineType } = customCanvasIdentity(args);
  const customBlocks = args.blocks as CanvasBlock[] | undefined;
  const customPages = args.pages as CanvasPage[] | undefined;

  const inputError = prepareCustomCanvasInput(customBlocks, customPages);
  if (inputError) return { success: false, error: inputError };

  const clampedBlocks = customBlocks && customBlocks.length > 0 ? clampAndDeoverlapBlocks(customBlocks) : customBlocks;
  const scene = buildDefaultCanvasScene(sceneId, title, engineType, clampedBlocks, customPages);
  try {
    return await sendCustomCanvasSave(scene, fetchFn);
  } catch (err) {
    return { success: false, error: errorMessage(err) };
  }
}

function announceSceneChange(sceneId: unknown): void {
  if (typeof sceneId === 'string') announceSceneChanged(sceneId);
}

async function runCanvasTool(
  name: string,
  args: Record<string, unknown>,
  fetchFn: typeof fetch
): Promise<{ success: boolean; data?: unknown; error?: string }> {
  if (name === 'generate_uml_diagram') return await executeGenerateUmlDiagram(args, fetchFn);
  if (name === 'apply_scene_ops') return await executeApplySceneOps(args, fetchFn);
  if (name === 'create_custom_canvas') return await executeCreateCustomCanvas(args, fetchFn);
  return { success: false, error: `Unknown tool: ${name}` };
}

export async function executeCanvasGeneratorTool(
  name: string,
  args: Record<string, unknown>,
  fetchFn: typeof fetch = fetch
): Promise<{ success: boolean; data?: unknown; error?: string }> {
  const result = await runCanvasTool(name, args, fetchFn);
  if (result.success) announceSceneChange(args.sceneId);
  return result;
}
