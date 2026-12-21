import { isStepSpec } from './visualSpecKind';
import type { ClipVisualSpec, StepVisualSpec, VisualTweenSpec, VisualMotionSpec, VisualNarrationSpec, VisualSpec, VisualTiming } from '../../types/visualSpec';
import { incompleteColours } from '../../visualTimeline/animatableProperties';
import { flattenVisualElements, STAGE_TARGET_IDS } from './allVisualElements';
import { stepTweenProblems } from './stepTweenProblems';

const MIN_SPEC_SPEED = 0.25;
const MAX_SPEC_SPEED = 8;

export function speedProblems(spec: VisualSpec): string[] {
  if (spec.speed === undefined) return [];
  const speed = spec.speed;
  const valid = typeof speed === 'number' && Number.isFinite(speed) && speed >= MIN_SPEC_SPEED && speed <= MAX_SPEC_SPEED;
  return valid ? [] : [`speed must be a number from ${MIN_SPEC_SPEED} to ${MAX_SPEC_SPEED} (got ${String(speed)})`];
}

const ID_PATTERN = /^[A-Za-z][A-Za-z0-9_-]*$/;

// Easing names the player understands; a clip with another name would play with no curve at all.
// The engine resolves these in visualTimeline/easing.ts; a test holds the two lists equal, so this file stays free of Anime.js.
export const KNOWN_EASINGS = [
  'linear',
  'inQuad', 'outQuad', 'inOutQuad', 'inCubic', 'outCubic', 'inOutCubic', 'inQuart', 'outQuart', 'inOutQuart',
  'inQuint', 'outQuint', 'inOutQuint', 'inSine', 'outSine', 'inOutSine', 'inCirc', 'outCirc', 'inOutCirc',
  'inExpo', 'outExpo', 'inOutExpo', 'inBack', 'outBack', 'inOutBack', 'inElastic', 'outElastic', 'inOutElastic',
  'inBounce', 'outBounce', 'inOutBounce', 'spring',
] as const;

// A timing window must start at or after the lesson's beginning and last a positive amount of time.
function timingProblems(owner: string, timing: VisualTiming): string[] {
  const problems: string[] = [];
  if (!(Number.isFinite(timing.startTime) && timing.startTime >= 0)) problems.push(`${owner}: startTime must be a finite number >= 0`);
  if (!(Number.isFinite(timing.duration) && timing.duration > 0)) problems.push(`${owner}: duration must be a finite number > 0`);
  return problems;
}

function attrIdProblem(attrs: Record<string, unknown> | undefined, seenAttrIds: Set<string>): string | null {
  const attrId = typeof attrs?.id === 'string' ? attrs.id : null;
  if (!attrId) return null;
  if (seenAttrIds.has(attrId)) return `duplicate SVG attrs.id "${attrId}"`;
  seenAttrIds.add(attrId);
  return null;
}

function validateElements(spec: VisualSpec): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const seenAttrIds = new Set<string>();
  const elements = isStepSpec(spec) ? flattenVisualElements(spec.elements) : spec.elements;
  for (const element of elements) {
    if (!ID_PATTERN.test(element.id)) problems.push(`element id "${element.id}" must match ${ID_PATTERN}`);
    if (seen.has(element.id)) problems.push(`duplicate element id "${element.id}"`);
    seen.add(element.id);
    const dupAttr = attrIdProblem(element.attrs, seenAttrIds);
    if (dupAttr) problems.push(dupAttr);
    if (!isStepSpec(spec)) problems.push(...timingProblems(`element "${element.id}"`, element.timing ?? { startTime: NaN, duration: NaN }));
  }
  return problems;
}

// A colour animates as three channels together; a motion with only some of them would paint nothing.
const colourProblems = (owner: string, keys: Iterable<string>): string[] =>
  incompleteColours(keys).map((css) => `${owner}: colour "${css}" needs ${css}R, ${css}G and ${css}B`);

// A path motion names a line on the stage or gives its own path, and animates travel (0 to 1) along it.
function pathProblems(owner: string, motion: VisualMotionSpec, knownIds: Set<string>): string[] {
  const path = motion.path;
  if (!path) return [];
  const problems: string[] = [];
  if (!path.along && !path.d) problems.push(`${owner}: path needs "along" (an arrow or line id) or "d" (an SVG path)`);
  if (path.along && !knownIds.has(path.along)) problems.push(`${owner}: path.along names unknown element "${path.along}"`);
  if (path.d && !/^\s*M/i.test(path.d)) problems.push(`${owner}: path.d must start with M`);
  if (!('travel' in motion.from)) problems.push(`${owner}: a path motion animates "travel" from 0 to 1`);
  return problems;
}

function targetProblems(owner: string, motion: VisualMotionSpec, knownIds: Set<string>): string[] {
  const problems: string[] = [];
  if (motion.targets.length === 0) problems.push(`${owner}: needs at least one target`);
  for (const target of motion.targets) {
    if (!knownIds.has(target)) problems.push(`${owner}: unknown target "${target}"`);
  }
  return problems;
}

// Every animated property has both ends, and both are finite numbers.
function propertyProblems(owner: string, motion: VisualMotionSpec, keys: Set<string>): string[] {
  const problems: string[] = [];
  for (const key of keys) {
    if (!(key in motion.from) || !(key in motion.to)) problems.push(`${owner}: property "${key}" needs both a from and a to value`);
  }
  for (const [key, value] of [...Object.entries(motion.from), ...Object.entries(motion.to)]) {
    if (!Number.isFinite(value)) problems.push(`${owner}: property "${key}" must be a finite number`);
  }
  return problems;
}

function validateMotion(motion: VisualMotionSpec, knownIds: Set<string>): string[] {
  const owner = `motion "${motion.id}"`;
  const problems = targetProblems(owner, motion, knownIds);
  if (!(KNOWN_EASINGS as readonly string[]).includes(motion.easing)) problems.push(`${owner}: unknown easing "${motion.easing}"`);
  const keys = new Set([...Object.keys(motion.from), ...Object.keys(motion.to)]);
  problems.push(...propertyProblems(owner, motion, keys));
  problems.push(...colourProblems(owner, keys));
  problems.push(...pathProblems(owner, motion, knownIds));
  problems.push(...timingProblems(owner, motion.timing));
  return problems;
}

function validateMotions(spec: ClipVisualSpec): string[] {
  const knownIds = new Set((spec.elements ?? []).map((element) => element.id));
  return (spec.motions ?? []).flatMap((motion) => validateMotion(motion, knownIds));
}

function validateNarrations(spec: ClipVisualSpec): string[] {
  return (spec.narrations ?? []).flatMap((narration: VisualNarrationSpec) => {
    const problems = timingProblems(`narration "${narration.id}"`, narration.timing);
    if (narration.text.trim() === '') problems.push(`narration "${narration.id}": text is empty`);
    return problems;
  });
}

/** The one problem a Studio project may still be saved with: an empty project is a draft, only a lesson must hold something. */
export const EMPTY_SPEC_PROBLEM = 'spec has no elements, motions or narrations';

/** True when a Studio project with these problems may be saved as a draft. */
export const savableAsDraft = (problems: readonly string[]): boolean => problems.every((problem) => problem === EMPTY_SPEC_PROBLEM);

// Every clip's window is independent, so the only whole-spec rule left is that the lesson is not empty.
function validateNotEmpty(spec: ClipVisualSpec): string[] {
  const hasClip = (spec.elements ?? []).length > 0 || (spec.motions ?? []).length > 0 || (spec.narrations ?? []).length > 0;
  return hasClip ? [] : [EMPTY_SPEC_PROBLEM];
}

function validateParams(stepId: string, params: VisualTweenSpec['params']): string[] {
  const valid = (value: unknown, depth = 0): boolean => {
    if (depth > 6) return false;
    if (typeof value === 'string' || typeof value === 'boolean') return true;
    if (typeof value === 'number') return Number.isFinite(value);
    if (Array.isArray(value)) return value.every((item) => valid(item, depth + 1));
    if (value && typeof value === 'object') return Object.entries(value).every(([key, item]) => allowed(key) && valid(item, depth + 1));
    return false;
  };
  return Object.entries(params).filter(([key, value]) => !allowed(key) || !valid(value)).map(([key]) => `step "${stepId}": invalid declarative param "${key}"`);
}

const allowed = (key: string): boolean => !/^(?:display|__proto__|constructor|prototype|on[A-Z].*)$/.test(key);

const validTime = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0;
const validLoop = (loop: unknown) => loop === false || typeof loop === 'number' && Number.isSafeInteger(loop) && loop >= 0;

function tweenTimeProblems(tween: VisualTweenSpec, windowMs?: number): string[] {
  const problems: string[] = [];
  const loop = tween.params.loop;
  if (loop === true && !(windowMs && Number.isFinite(windowMs))) problems.push('A continuous loop needs a finite step duration');
  if (loop !== undefined && loop !== true && !validLoop(loop)) problems.push('Invalid tween loop');
  for (const key of ['delay', 'duration', 'loopDelay']) {
    const time = tween.params[key];
    if (time !== undefined && !validTime(time)) problems.push('Invalid tween ' + key);
  }
  return problems;
}

function atProblems(stepId: string, at: VisualTweenSpec['at']): string[] {
  if (at === undefined) return [];
  const valid = typeof at === 'number'
    ? Number.isFinite(at) && at >= 0
    : /^(?:<<?|[A-Za-z][\w-]*)(?:[+-]=\d+(?:\.\d+)?)?$|^[+-]=\d+(?:\.\d+)?$/.test(at);
  return valid ? [] : [`step "${stepId}": tween "at" must be a finite number >= 0`];
}

function validateTween(stepId: string, tween: VisualTweenSpec, knownIds: Set<string>, windowMs?: number, kindsById?: Map<string, string>): string[] {
  const problems: string[] = [];
  const targets = Array.isArray(tween.targets) ? tween.targets : [tween.targets];
  if (targets.length === 0) problems.push(`step "${stepId}": tween needs at least one target`);
  for (const target of targets) {
    if (!knownIds.has(target) && !STAGE_TARGET_IDS.has(target)) problems.push(`step "${stepId}": unknown target "${target}"`);
  }
  problems.push(...validateParams(stepId, tween.params));
  if (tween.from) problems.push(...validateParams(stepId, tween.from));
  problems.push(...tweenTimeProblems(tween, windowMs), ...atProblems(stepId, tween.at));
  problems.push(...stepTweenProblems(tween, knownIds, kindsById).map((problem) => `step "${stepId}": ${problem}`));
  return problems;
}

function validateSteps(spec: StepVisualSpec): string[] {
  if (spec.steps.length === 0) return ['spec has no steps'];
  const flat = flattenVisualElements(spec.elements);
  const knownIds = new Set(flat.map((element) => element.id));
  const kindsById = new Map(flat.map((element) => [element.id, element.kind]));
  const stageIds = new Set((spec.pipeline?.stages ?? []).map((stage) => stage.id));
  const problems: string[] = [];
  const lessonMs = spec.steps.reduce((sum, step) => sum + (step.durationMs ?? 1000), 0);
  for (const tween of spec.lessonTweens ?? []) problems.push(...validateTween('lesson', tween, knownIds, lessonMs, kindsById));
  spec.steps.forEach((step) => {
    if (step.activeStage && !stageIds.has(step.activeStage)) {
      problems.push(`step "${step.id}": unknown activeStage "${step.activeStage}"`);
    }
    for (const id of [...(step.enter ?? []), ...(step.exit ?? [])]) {
      if (!knownIds.has(id)) problems.push('Unknown element ' + id + ' in step ' + step.id);
    }
    for (const tween of step.tweens) problems.push(...validateTween(step.id, tween, knownIds, step.durationMs, kindsById));
  });
  return problems;
}

export function validateVisualSpec(spec: VisualSpec): string[] {
  if (isStepSpec(spec)) return [...validateElements(spec), ...validateSteps(spec), ...speedProblems(spec)];
  return [...validateElements(spec), ...validateMotions(spec), ...validateNarrations(spec), ...validateNotEmpty(spec), ...speedProblems(spec)];
}

