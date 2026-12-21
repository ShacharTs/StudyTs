export const CLIP_ELEMENT_KINDS = ['ellipse', 'circle', 'rect', 'path', 'text', 'math', 'bubble'] as const;
export const VISUAL_ELEMENT_KINDS = [
  ...CLIP_ELEMENT_KINDS, 'line', 'polygon', 'polyline', 'g', 'tspan',
  'defs', 'linearGradient', 'radialGradient', 'stop', 'pattern', 'clipPath', 'mask', 'marker',
  'filter', 'feGaussianBlur', 'feDropShadow', 'feMerge', 'feMergeNode',
  'feOffset', 'feBlend', 'feColorMatrix', 'feComposite', 'feFlood',
] as const;

export type VisualElementKind = (typeof VISUAL_ELEMENT_KINDS)[number];

// Shapes the builder can place. The player never reads this; it only guides what the builder writes.
export type BuilderShape =
  | 'circle' | 'ellipse' | 'box' | 'rounded' | 'diamond' | 'triangle' | 'pointer'
  | 'line' | 'arrow' | 'text' | 'heading' | 'caption' | 'note' | 'pack';

export type BuilderSide = 'n' | 'e' | 's' | 'w';

export type LinkRoute = 'straight' | 'elbow' | 'curve';

// Every clip on the timeline is placed in seconds on the lesson clock, independently of every other clip.
// The start is where the clip begins; the duration is how long it lasts.
export interface VisualTiming {
  startTime: number;
  duration: number;
  // An open-ended clip runs to the lesson end instead of for `duration`, so it never vanishes as the lesson grows.
  // `duration` is then only a snapshot; a Length or a right-edge trim clears the flag. Absent means fixed timing.
  toEnd?: boolean;
}

// The window a freshly built element gets before its caller places it on the timeline. A zero duration keeps it hidden
// until a caller sets a real window, so an element is never saved on the timeline by accident.
export const UNTIMED: VisualTiming = { startTime: 0, duration: 0 };

// Shape factories build elements without a clip window; the caller adds `timing` before the element joins a spec.
export type DraftElement = Omit<VisualElementSpec, 'timing'>;

// Editor-only data on an element. The player and the validator ignore it.
export interface VisualElementBuilder {
  shape?: BuilderShape;
  // '<packId>/<objectId>' of the style-pack object this element is the main part of; set with shape 'pack'.
  pack?: string;
  // A short human name shown in the timeline and the edit popover; the id stays the technical handle.
  name?: string;
  // Bounding box for shapes drawn as paths (diamond, triangle, free lines).
  box?: { x: number; y: number; w: number; h: number };
  // A free line runs bottom-left to top-right instead of top-left to bottom-right.
  flip?: boolean;
  // Group identifier for compound objects (e.g. tape-<n>) that move, delete, duplicate together.
  group?: string;
  // An element that belongs to another (a node's text label); it moves and resizes with its parent.
  parent?: string;
  // A drawing an effect adds on top of its owner (a flow of dashes or a trace along an arrow, a token riding it). It is a
  // part of the owner (parent) named by the effect group that made it, so removing the effect removes it. Only its own
  // motions play on it: an effect on the owner does not reach it.
  overlay?: string;
  // Generated from a step's Say block; never edited by hand.
  say?: boolean;
  // Set when the builder hid this element at the start because a Show block reveals it later.
  autoHidden?: boolean;
  // Set when the builder prepared this element to be drawn in by a Draw block.
  autoDrawn?: boolean;
  // An overlay or token made for an animation effect; rebuilt from the blocks on every edit.
  fx?: true;
  // A connector between two elements; its path is recomputed when either moves.
  link?: { from: string; to: string; arrow: boolean; route?: LinkRoute; fromPort?: BuilderSide; toPort?: BuilderSide; bend?: number; labelStart?: string; labelEnd?: string; head?: 'solid' | 'open' | 'notched' };
}

// A canvas entity. It is drawn only while its timing window is open; outside it the element is hidden.
export interface VisualElementSpec {
  id: string;
  kind: VisualElementKind;
  attrs: Record<string, number | string>;
  style?: Record<string, number | string>;
  content?: string;
  builder?: VisualElementBuilder;
  children?: VisualElementSpec[];
  timing?: VisualTiming;
  // Editor-only visibility and lock state, set from the track headers; the player honours hidden and ignores locked.
  hidden?: boolean;
  locked?: boolean;
}

// One motion clip: an animation that moves from its `from` values to its `to` values over its own timing window.
// Values are numbers per property, so the engine can interpolate every frame with the clip's easing.
export interface VisualMotionSpec {
  id: string;
  // Element ids the motion moves.
  targets: string[];
  // Effect name the editor shows ("pulse", "fade", ...); the player only reads the property values.
  effect: string;
  from: Record<string, number>;
  to: Record<string, number>;
  // Easing name the player maps the progress through (for example "linear", "outQuad", "outCubic").
  easing: string;
  timing: VisualTiming;
  // Editor-only: the steps of one applied effect (a pulse is a swell and a settle) share a group, so they are listed and edited as one.
  group?: string;
  // A path morph: the element's own path becomes this path as `morph` runs from 0 to 1 (same command sequence).
  morph?: { to: string };
  // A path the targets travel along. The motion's `travel` value (0 at the start of the path, 1 at its end) places the
  // centre of each target on the path, so any easing, trim or split of the clip moves it along the same line.
  path?: VisualMotionPath;
}

// Where a path motion goes: an arrow or line already on the stage (its shaft, start to end), or a path of its own in stage
// units (absolute M, L, Q, C and Z commands).
export interface VisualMotionPath {
  along?: string;
  d?: string;
  // Travel the path end to start.
  reverse?: boolean;
  // Turn the object to face the way it travels.
  orient?: boolean;
}

// One narration clip: the text shown as a subtitle while its timing window is open.
export interface VisualNarrationSpec {
  id: string;
  text: string;
  timing: VisualTiming;
}

// One sound clip on the audio track: a music file or a recording the author added, played while its window is open.
export interface VisualAudioSpec {
  id: string;
  // The file's name as the author knows it, shown on the clip.
  name: string;
  // Where the file is served, /api/studio-audio/<file>.
  src: string;
  timing: VisualTiming;
  // Seconds into the file where the clip starts playing (a clip trimmed on its left starts later in the file).
  offset?: number;
  // 0 to 1; 1 when left out.
  volume?: number;
  // The whole file's length in seconds, so a clip is never stretched past the end of its sound.
  fileDuration?: number;
  // Seconds over which the sound rises at the start and falls at the end.
  fade?: number;
}

export interface VisualPipelineSpec {
  stages: Array<{ id: string; label: string; description?: string; color?: string }>;
}

export interface VisualTweenSpec {
  targets: string | string[];
  params: Record<string, unknown>;
  from?: Record<string, number | string>;
  at?: number | string;
  stagger?: StaggerSpec;
  motionPath?: { along?: string; d?: string; orient?: boolean; reverse?: boolean };
  morphTo?: { to: string; precision?: number };
  drawable?: [number, number];
  countTo?: { from?: number; to: number; decimals?: number; prefix?: string; suffix?: string };
  scrambleText?: { text?: string; chars?: string };
  splitText?: { by?: 'chars' | 'words' | 'lines' };
  builder?: VisualTweenBuilder;
}

export type StepEaseSpec = string | { kind: 'spring'; mass?: number; stiffness?: number; damping?: number; velocity?: number; bounce?: number; duration?: number }
  | { kind: 'cubicBezier'; points: [number, number, number, number] }
  | { kind: 'steps'; steps: number; fromStart?: boolean }
  | { kind: 'linear'; stops: Array<number | string> };

export interface StaggerSpec {
  each?: number;
  value?: number | [number, number] | string;
  start?: number;
  from?: 'first' | 'last' | 'center' | 'random' | number | [number, number];
  grid?: [number, number];
  axis?: 'x' | 'y';
  ease?: StepEaseSpec;
  reversed?: boolean;
}

export interface BuilderBlockParams {
  translateX?: number[];
  translateY?: number[];
  rotate?: number[];
  scale?: number[];
  opacity?: number[];
  easing?: string;
}

export type BuilderBlockAction = 'show' | 'hide' | 'highlight' | 'dim' | 'draw' | 'move' | 'say' | 'calm' | 'fill' | 'pulse' | 'flow' | 'spark' | 'frame' | 'travel' | 'sweep' | 'callout' | 'fade' | 'tint' | 'outline' | 'soften' | 'grow' | 'bounce' | 'typeIn' | 'pack';

export interface BuilderBlock {
  action: BuilderBlockAction;
  target?: string;
  ease?: string;
  speed?: 'fast' | 'normal' | 'slow';
  at?: number;
  duration?: number;
  to?: { x: number; y: number };
  color?: string;
  text?: string;
  effect?: string;
  params?: BuilderBlockParams;
}

export interface VisualStepBuilder {
  blocks?: BuilderBlock[];
  together?: boolean;
}

export interface VisualStepSpec {
  id: string;
  title?: string;
  durationMs?: number;
  whatChanged: string;
  why: string;
  concept?: string;
  activeStage?: string;
  enter?: string[];
  exit?: string[];
  tweens: VisualTweenSpec[];
  labels?: Record<string, number>;
  builder?: VisualStepBuilder;
}

export interface VisualSpecBase {
  specVersion?: number;
  id: string;
  title?: string;
  viewBox: string;
  speed?: number;
  elements: VisualElementSpec[];
  pipeline?: VisualPipelineSpec;
  source?: unknown;
}

export type StepVisualElementSpec = VisualElementSpec;

export interface StepVisualSpec extends Omit<VisualSpecBase, 'elements'> {
  elements: StepVisualElementSpec[];
  steps: VisualStepSpec[];
  // Absolute times let an animation continue across step boundaries.
  lessonTweens?: VisualTweenSpec[];
}

export type ClipVisualElementSpec = VisualElementSpec & { timing: VisualTiming };

export interface ClipVisualSpec extends Omit<VisualSpecBase, 'elements'> {
  elements: ClipVisualElementSpec[];
  motions: VisualMotionSpec[];
  narrations: VisualNarrationSpec[];
  audio?: VisualAudioSpec[];
  voice?: boolean;
}

export type VisualSpec = StepVisualSpec | ClipVisualSpec;

export interface VisualTweenBuilder { generated: true }
