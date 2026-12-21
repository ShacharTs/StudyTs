/**
 * Renders a whole lesson into one MP4. Each frame is the lesson's state at that moment, sampled with the same evaluator
 * the player uses, so the video matches what plays on screen. The stage is mounted off-screen rather than hidden,
 * because the SVG needs real layout before the rasterizer can read it.
 */
import { createElement, createRef, type RefObject } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { flushSync } from 'react-dom';
import type { ClipVisualSpec as VisualSpec } from '@core/types/visualSpec';
import { evaluateFrame } from '@core/visualTimeline/evaluateFrame';
import { parseViewBox } from '@core/shared/stageSize';
import { drawElement, writeElementValues } from '@engine/visualClipPlayer';
import { lessonLengthMs } from '@engine/visualClipPlayer';
import { createMp4Encoder, type Mp4Encoder } from './encodeMp4';
import { narrationTrack } from './narrationTrack';
import { rasterizeSvgToCanvas } from './rasterizeSvg';
import { loadKatex } from '@engine/latex/katexLoader';

import { VIDEO_FPS, VIDEO_HEIGHT, VIDEO_WIDTH, type ExportFps } from './videoSettings';

export { VIDEO_FPS };
export type { ExportFps };

const MICROSECONDS_PER_SECOND = 1000000;
// Pushes the stage far left, outside the viewport, while keeping it laid out (display:none would skip layout).
const OFFSCREEN_LEFT_PX = -10000;
const STAGE_BACKGROUND_TOKEN = '--stage-bg';
const YIELD_DELAY_MS = 0;
const YIELD_EVERY_FRAMES = 8;
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

// Caption sizes are fractions of the stage height, so the line stays the same proportion at any video size.
const CAPTION_MAX_CHARS = 40;
const CAPTION_FONT_RATIO = 0.045;
const CAPTION_LINE_HEIGHT_RATIO = 1.3;
const CAPTION_BOTTOM_RATIO = 0.04;
// A rough average glyph width; the plate is sized from it, so a little slack is fine.
const CAPTION_CHAR_WIDTH_RATIO = 0.6;
const CAPTION_PADDING_RATIO = 0.5;
// The plate is dark in both app themes, so the text stays light; a theme token could go dark and vanish in the file.
// eslint-disable-next-line no-restricted-syntax -- drawn into the exported video file, so it must not follow the theme
const CAPTION_TEXT_FILL = '#ffffff';
// The rasterized SVG cannot see page fonts, so it names system ones; without a family the browser falls back to a serif.
const CAPTION_FONT_FAMILY = "'Segoe UI', system-ui, -apple-system, Arial, sans-serif";
const CAPTION_PLATE_FILL = 'rgba(0, 0, 0, 0.8)';

export interface ExportClipVideoOptions {
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
  fps?: ExportFps;
}

interface MountedStage {
  svg: SVGSVGElement;
  groups: Map<string, SVGGElement>;
  caption: SVGGElement;
  unmount: () => void;
}

// The stage as the player draws it at rest: every element in its own group, so each frame can write its values.
// The caption group is empty here; each frame fills it with that moment's narration line.
function ExportStage({ spec, svgRef }: { spec: VisualSpec; svgRef: RefObject<SVGSVGElement | null> }) {
  return createElement(
    'svg',
    { ref: svgRef, viewBox: spec.viewBox, width: VIDEO_WIDTH, height: VIDEO_HEIGHT },
    spec.elements.map((element) => createElement('g', { key: element.id, 'data-element-id': element.id }, drawElement(element))),
    createElement('g', { 'data-caption': '' }),
  );
}

// Splits on whitespace so a word is never cut, which keeps Hebrew words intact too; a word longer than the limit gets its own line.
export function wrapCaption(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (Array.from(`${current} ${word}`).length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

// Draws the caption centred at the foot of the stage, on a dark plate so it reads over any picture.
// Text-anchor middle centres each line on its own x, so the browser's bidi handling sets Hebrew and mixed lines correctly.
function writeCaption(group: SVGGElement, text: string | null, size: { w: number; h: number }): void {
  group.replaceChildren();
  if (!text) return;
  const lines = wrapCaption(text, CAPTION_MAX_CHARS);
  if (lines.length === 0) return;

  const fontSize = size.h * CAPTION_FONT_RATIO;
  const lineHeight = fontSize * CAPTION_LINE_HEIGHT_RATIO;
  const centreX = size.w / 2;
  const lastBaseline = size.h - size.h * CAPTION_BOTTOM_RATIO;
  const firstBaseline = lastBaseline - lineHeight * (lines.length - 1);
  const padding = fontSize * CAPTION_PADDING_RATIO;
  const longest = Math.max(...lines.map((line) => Array.from(line).length));
  const plateWidth = longest * fontSize * CAPTION_CHAR_WIDTH_RATIO + padding * 2;
  const plateTop = firstBaseline - fontSize * 0.8 - padding;
  const plateHeight = lastBaseline - plateTop + padding;

  const plate = document.createElementNS(SVG_NAMESPACE, 'rect');
  plate.setAttribute('x', String(centreX - plateWidth / 2));
  plate.setAttribute('y', String(plateTop));
  plate.setAttribute('width', String(plateWidth));
  plate.setAttribute('height', String(plateHeight));
  plate.setAttribute('rx', String(fontSize * 0.3));
  plate.setAttribute('fill', CAPTION_PLATE_FILL);
  group.appendChild(plate);

  const textNode = document.createElementNS(SVG_NAMESPACE, 'text');
  textNode.setAttribute('x', String(centreX));
  textNode.setAttribute('y', String(firstBaseline));
  textNode.setAttribute('font-size', String(fontSize));
  textNode.setAttribute('text-anchor', 'middle');
  textNode.setAttribute('font-family', CAPTION_FONT_FAMILY);
  textNode.setAttribute('font-weight', '600');
  textNode.setAttribute('fill', CAPTION_TEXT_FILL);
  lines.forEach((line, index) => {
    const span = document.createElementNS(SVG_NAMESPACE, 'tspan');
    span.setAttribute('x', String(centreX));
    span.setAttribute('dy', index === 0 ? '0' : String(lineHeight));
    span.textContent = line;
    textNode.appendChild(span);
  });
  group.appendChild(textNode);
}

function mountStage(spec: VisualSpec): MountedStage {
  const container = document.createElement('div');
  container.setAttribute('aria-hidden', 'true');
  Object.assign(container.style, {
    position: 'fixed',
    left: `${OFFSCREEN_LEFT_PX}px`,
    top: '0',
    width: `${VIDEO_WIDTH}px`,
    height: `${VIDEO_HEIGHT}px`,
    pointerEvents: 'none',
  });
  document.body.appendChild(container);

  const root: Root = createRoot(container);
  const svgRef = createRef<SVGSVGElement>();
  // flushSync commits synchronously, so the svg ref is set before the frames are drawn.
  flushSync(() => root.render(createElement(ExportStage, { spec, svgRef })));

  const svg = svgRef.current;
  const unmount = () => {
    root.unmount();
    container.remove();
  };
  if (!svg) {
    unmount();
    throw new Error('The lesson stage did not render for video export.');
  }
  const groups = new Map<string, SVGGElement>();
  svg.querySelectorAll<SVGGElement>('g[data-element-id]').forEach((node) => {
    groups.set(node.dataset.elementId ?? '', node);
  });
  const caption = svg.querySelector<SVGGElement>('g[data-caption]');
  if (!caption) {
    unmount();
    throw new Error('The lesson stage has no caption layer for video export.');
  }
  return { svg, groups, caption, unmount };
}

// Fails loudly on a missing token: a guessed colour would silently disagree with the player's stage.
function readStageBackground(): string {
  const value = getComputedStyle(document.documentElement).getPropertyValue(STAGE_BACKGROUND_TOKEN).trim();
  if (!value) throw new Error(`The stage background token ${STAGE_BACKGROUND_TOKEN} is not defined.`);
  return value;
}

// Lets the page paint between frames so a long render does not freeze the tab.
function yieldToUi(): Promise<void> {
  const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
  if (scheduler?.yield) return scheduler.yield();
  return new Promise((resolve) => setTimeout(resolve, YIELD_DELAY_MS));
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('MP4 export was cancelled.', 'AbortError');
}

// One frame per 1/fps second over the whole lesson, always at least one, so an empty lesson still gives a still picture.
export function frameTimes(lengthMs: number, fps: number): number[] {
  const count = Math.max(1, Math.ceil((lengthMs / 1000) * fps));
  return Array.from({ length: count }, (_unused, index) => index / fps);
}

async function renderFrames(
  stage: MountedStage,
  spec: VisualSpec,
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  encoder: Mp4Encoder,
  options: ExportClipVideoOptions,
  fps: ExportFps,
): Promise<void> {
  const background = readStageBackground();
  const captionSize = parseViewBox(spec.viewBox);
  const times = frameTimes(lessonLengthMs(spec), fps);
  const timings = { flattenMs: 0, decodeMs: 0 };
  const startedAt = performance.now();
  for (const [index, seconds] of times.entries()) {
    throwIfAborted(options.signal);
    const frame = evaluateFrame(spec, seconds);
    for (const element of spec.elements) {
      const node = stage.groups.get(element.id);
      const state = frame.elements[element.id];
      if (node && state) writeElementValues(node, state.visible, state.values, state.morphTo);
    }
    writeCaption(stage.caption, frame.narration, captionSize);
    await rasterizeSvgToCanvas(stage.svg, ctx, VIDEO_WIDTH, VIDEO_HEIGHT, background, timings);
    const timestampUs = Math.round((index * MICROSECONDS_PER_SECOND) / fps);
    const nextTimestampUs = Math.round(((index + 1) * MICROSECONDS_PER_SECOND) / fps);
    await encoder.addFrame(canvas, timestampUs, nextTimestampUs - timestampUs);
    options.onProgress?.(index + 1, times.length);
    if ((index + 1) % YIELD_EVERY_FRAMES === 0) await yieldToUi();
  }
  console.info('[video] clip export timing', {
    specId: spec.id,
    fps,
    frames: times.length,
    totalMs: Math.round(performance.now() - startedAt),
    flattenMs: Math.round(timings.flattenMs),
    decodeMs: Math.round(timings.decodeMs),
    waitForDrainMs: Math.round(encoder.getDrainMs?.() ?? 0),
  });
}

export async function exportClipVideo(spec: VisualSpec, options: ExportClipVideoOptions = {}): Promise<Blob> {
  const fps = options.fps ?? VIDEO_FPS;
  // The spoken narration is made first, so the encoder knows whether the video has a sound track.
  const audio = await narrationTrack(spec, frameTimes(lessonLengthMs(spec), fps).length / fps).catch(() => null);
  // Encoder before the stage: an unsupported browser fails before anything is mounted on the page.
  const encoder = await createMp4Encoder({ width: VIDEO_WIDTH, height: VIDEO_HEIGHT, fps, audio });
  let stage: MountedStage | null = null;
  let finished = false;
  try {
    throwIfAborted(options.signal);
    await loadKatex().catch(() => undefined);
    await document.fonts?.ready?.catch(() => undefined);
    throwIfAborted(options.signal);
    stage = mountStage(spec);
    const canvas = document.createElement('canvas');
    canvas.width = VIDEO_WIDTH;
    canvas.height = VIDEO_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('A 2D canvas is unavailable, so MP4 export cannot run.');
    }

    await renderFrames(stage, spec, canvas, ctx, encoder, options, fps);
    const blob = await encoder.finish();
    finished = true;
    return blob;
  } finally {
    stage?.unmount();
    if (!finished) encoder.dispose();
  }
}
