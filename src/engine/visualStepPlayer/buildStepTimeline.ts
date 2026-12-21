import { resolveStepEase } from '@core/visualTimeline/easing';
import { isRecord } from '@core/shared/valueHelpers';
import { STAGE_TARGET_IDS, flattenVisualElements } from '@core/validation/visualSpec/allVisualElements';
import { resolveTweenAtMs, tweenDurationMs, tweenWindowEndMs } from '@core/visualTimeline/stepTweenTiming';
import { createTimeline, stagger, svg, type AnimationParams, type Timeline } from 'animejs';
import type { VisualSpec, VisualTweenSpec } from './visualSpec';
import { morphablePathParams } from './morphablePathParams';
import { emptyStepSpecMs } from '@core/visualBuilder/emptyStepTiming';
import { sizeTracks } from './sizeTracks';
import { addDrawableTween, addSplitTextTween, addStageViewBoxTween, hydrateMorphTarget } from './stageTweens';

export const VISUAL_ID_ATTRIBUTE = 'data-visual-id';

const DEFAULT_TWEEN_MS = 1000;

export interface StepTimeline {
  timeline: Timeline;
  boundaries: number[];
}

interface ScaledTween {
  at: number | string;
  params: AnimationParams;
}

function hasKeyframedDuration(keyframes: unknown): boolean {
  return Array.isArray(keyframes) && keyframes.some((frame) => isRecord(frame) && typeof frame.duration === 'number');
}

// Scales in time, not by a playback rate, so boundaries stay exact at any speed.
function scaleTween(tween: VisualTweenSpec, factor: number): ScaledTween {
  const values: Record<string, unknown> = { ...tween.params };
  for (const [key, start] of Object.entries(tween.from ?? {})) {
    const track = values[key];
    values[key] = Array.isArray(track) && track[0] && typeof track[0] === 'object'
      ? [{ ...track[0], from: start }, ...track.slice(1)]
      : [start, track];
  }
  if (values.ease !== undefined) values.ease = resolveStepEase(values.ease as Parameters<typeof resolveStepEase>[0]);
  if (values.duration === undefined && !hasKeyframedDuration(values.keyframes)) values.duration = DEFAULT_TWEEN_MS;
  const scaleFrames = (value: unknown): unknown => Array.isArray(value)
    ? value.map(scaleFrames)
    : value && typeof value === 'object' && !('stagger' in value)
      ? Object.fromEntries(Object.entries(value).map(([key, part]) => {
        if (key === 'ease') return [key, resolveStepEase(part as Parameters<typeof resolveStepEase>[0])];
        return [key, (key === 'duration' || key === 'delay') && typeof part === 'number' ? part * factor : scaleFrames(part)];
      }))
      : value;
  const scaled: Record<string, unknown> = Object.fromEntries(Object.entries(values).map(([key, value]) => [key,
    (key === 'duration' || key === 'delay' || key === 'loopDelay') && typeof value === 'number' ? value * factor : scaleFrames(value)]));
  return { at: tween.at ?? 0, params: scaled as AnimationParams };
}

// A tween with this marker param types its text in instead of animating a number.
const TYPE_MARKER = 'typeText';

const CSS_VAR_PATTERN = /var\((--[\w-]+)(?:\s*,\s*([^)]*))?\)/g;

const resolveTokens = (styles: CSSStyleDeclaration, value: string): string =>
  value.replace(CSS_VAR_PATTERN, (_match, name: string, fallback: string | undefined) =>
    styles.getPropertyValue(name).trim() || fallback?.trim() || '',
  );

// The tween engine cannot interpolate var(--token) colours: a token target turns transparent and a token start value
// freezes the tween. Both ends are resolved to concrete colours up front.
function resolveStyleTracks(root: Element, params: AnimationParams): AnimationParams {
  const styles = getComputedStyle(root);
  const filterStyle = root.ownerDocument.createElement('div').style;
  const resolve = (value: unknown, property?: string): unknown => {
    if (typeof value === 'string') {
      const resolved = resolveTokens(styles, value) || value;
      if (property !== 'filter') return resolved;
      // Browser serialization orders drop-shadow colours before its lengths. Match that order when tweening from CSS.
      filterStyle.filter = '';
      filterStyle.filter = resolved;
      return filterStyle.filter || resolved;
    }
    if (Array.isArray(value)) return value.map((part) => resolve(part, property));
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, part]) =>
        [key, resolve(part, key === 'from' || key === 'to' ? property : key)]));
    }
    return value;
  };
  return resolve(params) as AnimationParams;
}

// The text at any time depends only on progress, including when the user seeks backwards.
function addTyping(timeline: Timeline, targets: Element[], spec: VisualSpec, params: AnimationParams, at: number | string, scramble?: VisualTweenSpec['scrambleText']): void {
  const timing: Record<string, unknown> = { ...params };
  delete timing[TYPE_MARKER];
  const duration = typeof timing.duration === 'number' ? timing.duration : DEFAULT_TWEEN_MS;
  for (const el of targets) {
    const node = el.localName === 'text' ? el : (el.querySelector('text, div') ?? el);
    const full = scramble?.text ?? textForTarget(el, spec, node);
    const letters = { count: 0 };
    node.textContent = '';
    const update = () => {
      const revealed = Math.round(letters.count);
      const chars = scramble?.chars || 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
      node.textContent = full.slice(0, revealed) + (scramble
        ? full.slice(revealed).replace(/\S/g, (_, index: number) => chars[(index * 17 + revealed * 13) % chars.length])
        : '');
    };
    timeline.add(letters, { count: [0, full.length], duration, ease: 'linear', onUpdate: update } as unknown as AnimationParams, at);
  }
}

function textForTarget(el: Element, spec: VisualSpec, node: Element): string {
  const id = el.getAttribute(VISUAL_ID_ATTRIBUTE);
  return flattenVisualElements(spec.elements).find((item) => item.id === id)?.content ?? node.textContent ?? '';
}

function targetIndex(root: Element): Map<string, Element> {
  const elements = new Map<string, Element>();
  for (const node of root.querySelectorAll(`[${VISUAL_ID_ATTRIBUTE}]`)) {
    const id = node.getAttribute(VISUAL_ID_ATTRIBUTE);
    if (id) elements.set(id, node);
  }
  const stage = root.localName === 'svg' ? root : root.querySelector('svg');
  if (stage) for (const id of STAGE_TARGET_IDS) elements.set(id, elements.get(id) ?? stage);
  return elements;
}

function resolveTargets(index: ReadonlyMap<string, Element>, ids: string | string[]): Element[] {
  const list = Array.isArray(ids) ? ids : [ids];
  return [...new Set(list.flatMap((id) => {
    const target = index.get(id);
    return target ? [target] : [];
  }))];
}

function addSizeTween(timeline: Timeline, targets: Element[], params: Record<string, unknown>, at: number): void {
  for (const target of targets) timeline.add(target, morphablePathParams(sizeTracks(target, params) as AnimationParams), at);
}

function addTargetAnimation(timeline: Timeline, targets: Element[], spec: VisualSpec, tween: VisualTweenSpec, params: Record<string, unknown>, at: number): number {
  if (addStageViewBoxTween(timeline, targets, spec.viewBox, params, at)) return targets.length;
  if (tween.countTo) { addCounter(timeline, targets, tween.countTo, params, at); return targets.length; }
  if (tween.splitText) return addSplitTextTween(timeline, targets, spec.elements, morphablePathParams(params as AnimationParams) as Record<string, unknown>, tween.splitText.by, at);
  if (TYPE_MARKER in tween.params || tween.scrambleText) { addTyping(timeline, targets, spec, params as AnimationParams, at, tween.scrambleText); return targets.length; }
  if (tween.drawable || params.draw !== undefined) addDrawableTween(timeline, targets, tween.drawable, morphablePathParams(params as AnimationParams) as Record<string, unknown>, at);
  else if (params.width !== undefined || params.height !== undefined) addSizeTween(timeline, targets, params, at);
  else timeline.add(targets, morphablePathParams(params as AnimationParams), at);
  return targets.length;
}

function addCounter(timeline: Timeline, targets: Element[], settings: NonNullable<VisualTweenSpec['countTo']>, params: Record<string, unknown>, at: number) {
  const { from = 0, to, decimals = 0, prefix = '', suffix = '' } = settings;
  for (const el of targets) {
    const node = el.localName === 'text' ? el : el.querySelector('text, div') ?? el;
    const counter = { value: from };
    const update = () => { node.textContent = `${prefix}${counter.value.toFixed(decimals)}${suffix}`; };
    timeline.add(counter, { value: [from, to], duration: params.duration, ...(params.ease ? { ease: params.ease } : {}), onUpdate: update } as unknown as AnimationParams, at);
  }
}

function hydrateStagger(tween: VisualTweenSpec, params: Record<string, unknown>, factor: number) {
  if (tween.stagger?.each !== undefined) params.delay = stagger(tween.stagger.each * factor, { ...tween.stagger, start: (tween.stagger.start ?? 0) * factor, ease: tween.stagger.ease ? resolveStepEase(tween.stagger.ease) : undefined } as never);
  for (const [key, value] of Object.entries(params)) {
    if (value && typeof value === 'object' && 'stagger' in value) {
      const descriptor = (value as { stagger: Record<string, unknown> }).stagger;
      const options = descriptor.ease ? { ...descriptor, ease: resolveStepEase(descriptor.ease as Parameters<typeof resolveStepEase>[0]) } : descriptor;
      params[key] = stagger(descriptor.value as number, options as never);
    }
  }
}

function reverseMotion(motion: ReturnType<typeof svg.createMotionPath>, params: Record<string, unknown>) {
  for (const [key, resolve] of Object.entries(motion)) {
    params[key] = (target: Element, index: number, targets: Element[]) => {
      const track = (resolve as unknown as (target: Element, index: number, targets: Element[]) => {
        from: number; to: number; modifier: (value: number) => number;
      })(target, index, targets);
      return {
        ...track,
        modifier: (value: number) => track.modifier(track.to - value) + (key === 'rotate' ? 180 : 0),
      };
    };
  }
}

function hydrateMotionPath(root: Element, motionPath: NonNullable<VisualTweenSpec['motionPath']>, params: Record<string, unknown>) {
  let path: Element | null = null;
  if (motionPath.along) path = root.querySelector(`[${VISUAL_ID_ATTRIBUTE}="${motionPath.along}"]`);
  else if (motionPath.d) {
    path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', motionPath.d);
  }
  const label = motionPath.along ?? motionPath.d ?? 'unknown';
  if (!path) throw new Error(`motionPath could not resolve target "${label}"`);
  const motion = svg.createMotionPath(path);
  if (!motion) throw new Error(`motionPath could not create motion from "${label}"`);
  if (motionPath.reverse) reverseMotion(motion, params);
  else Object.assign(params, motion);
  if (motionPath.orient === false) delete params.rotate;
}

function hydrateSvg(root: Element, targets: Element[], tween: VisualTweenSpec, params: Record<string, unknown>) {
  if (tween.motionPath) hydrateMotionPath(root, tween.motionPath, params);
  if (tween.morphTo) hydrateMorphTarget(root, targets, tween.morphTo, params);
}

// holdFirstMs gives a tween-less first step a timer; only the studio asks for it, so classic and lecture keep frame 0 at rest.
export function buildStepTimeline(root: Element, spec: VisualSpec, onTime?: (ms: number) => void, holdFirstMs?: number): StepTimeline {
  const boundaries: number[] = [];
  const targetsById = targetIndex(root);
  // Spec time is in the builder's units; the timeline runs at 1/speed of it.
  const factor = 1 / (spec.speed ?? 1);
  let lastTime = 0;
  let isClamping = false;

  const timeline = createTimeline({
    autoplay: false,
    onUpdate: (self) => {
      if (isClamping) return;
      const current = self.currentTime;
      if (!self.paused) onTime?.(current);
      if (self.paused) {
        lastTime = current;
        return;
      }

      for (const boundary of boundaries) {
        if (boundary > 0 && lastTime < boundary && current >= boundary) {
          isClamping = true;
          try {
            self.pause();
            self.seek(boundary);
            lastTime = boundary;
          } finally {
            isClamping = false;
          }
          break;
        }
      }
      lastTime = self.currentTime;
    },
  });

  function addTweens(tweens: VisualTweenSpec[], stepStart: number, labels: Record<string, number>, windowMs?: number) {
    let previous = { start: stepStart, end: stepStart };
    for (const tween of tweens) {
      const scaled = scaleTween(tween, factor);
      const targets = resolveTargets(targetsById, tween.targets);
      const at = resolveTweenAtMs(tween.at, labels, previous, stepStart, factor);
      const params: Record<string, unknown> = { ...resolveStyleTracks(root, scaled.params) };
      const duration = tweenDurationMs(tween, factor);
      const delay = Number(params.delay ?? 0);
      const loopDelay = Number(params.loopDelay ?? 0);
      if (params.loop === true) {
        const available = (windowMs ?? 0) * factor - (at - stepStart) - delay;
        if (available < duration) continue;
        params.loop = Math.max(0, Math.floor((available + loopDelay) / Math.max(1, duration + loopDelay)) - 1);
      }
      hydrateStagger(tween, params, factor);
      hydrateSvg(root, targets, tween, params);
      const targetCount = addTargetAnimation(timeline, targets, spec, tween, params, at);
      const resolved = { ...tween, params: { ...tween.params, loop: params.loop } };
      previous = { start: at, end: tweenWindowEndMs(resolved, at, targetCount, factor) };
    }
  }

  spec.steps.forEach((step, index) => {
    const stepStart = timeline.duration;
    timeline.label(`step-${index}`, stepStart);
    for (const [name, ms] of Object.entries(step.labels ?? {})) timeline.label(`step-${index}:${name}`, stepStart + ms * factor);
    addTweens(step.tweens, stepStart, step.labels ?? {}, step.durationMs);
    // A narration-only step has no tween to give it length; a timer keeps it a real, timed step so Next does not skip it.
    const emptyHold = index > 0 ? emptyStepSpecMs(spec.speed ?? 1) : holdFirstMs;
    const hold = step.durationMs ?? (step.tweens.length === 0 ? emptyHold : undefined);
    if (hold) timeline.add({ duration: hold * factor }, stepStart);
    boundaries.push(timeline.duration);
  });

  // Add global tracks only after recording navigation points. A long track
  // must never push a later step out of its intended position.
  if (spec.lessonTweens?.length) {
    addTweens(spec.lessonTweens, 0, {}, timeline.duration / factor);
    boundaries[boundaries.length - 1] = timeline.duration;
  }
  return { timeline, boundaries };
}
