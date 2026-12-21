/** The sketch pad's drawing, as plain strokes: easy to undo, and testable without a canvas. */

export const SHEET = { width: 960, height: 540 };

// Dark ink on white paper whatever the app theme is, so a saved drawing reads the same everywhere.
// eslint-disable-next-line no-restricted-syntax -- ink and paper are saved into the PNG, so they must not follow the theme
const PAPER = '#ffffff';
// eslint-disable-next-line no-restricted-syntax -- ink and paper are saved into the PNG, so they must not follow the theme
const INK = '#111111';
const INK_WIDTH = 3;
const ERASER_WIDTH = 28;

export type SketchTool = 'pen' | 'line' | 'eraser';
export type SheetPoint = [number, number];

export interface Stroke {
  tool: SketchTool;
  points: SheetPoint[];
}

// A straight line is only its two ends; the second one follows the pointer.
export function extendStroke(stroke: Stroke, point: SheetPoint): Stroke {
  const kept = stroke.tool === 'line' ? stroke.points.slice(0, 1) : stroke.points;
  return { ...stroke, points: [...kept, point] };
}

export function paint(context: CanvasRenderingContext2D, strokes: Stroke[]): void {
  context.fillStyle = PAPER;
  context.fillRect(0, 0, SHEET.width, SHEET.height);
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const { tool, points } of strokes) {
    context.strokeStyle = tool === 'eraser' ? PAPER : INK;
    context.lineWidth = tool === 'eraser' ? ERASER_WIDTH : INK_WIDTH;
    context.beginPath();
    context.moveTo(...points[0]);
    // A single tap still draws a dot, because the round cap paints a zero-length line.
    for (const point of points.length > 1 ? points.slice(1) : points) context.lineTo(...point);
    context.stroke();
  }
}

export function toSheetPoint(
  at: { clientX: number; clientY: number },
  box: { left: number; top: number; width: number; height: number },
): SheetPoint {
  const scaleX = box.width ? SHEET.width / box.width : 1;
  const scaleY = box.height ? SHEET.height / box.height : 1;
  return [(at.clientX - box.left) * scaleX, (at.clientY - box.top) * scaleY];
}
