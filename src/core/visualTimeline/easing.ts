import { eases, spring, cubicBezier, steps, linear } from 'animejs';
import type { StepEaseSpec, VisualMotionSpec } from '../types/visualSpec';

type EaseFunction = (t: number) => number;

// Anime.js owns the curves. This table resolves each clip's easing name once, and the player's timeline, the editor's
// frame evaluation and the split-motion math all use these same functions, so they cannot drift apart.
// Names follow Anime.js ("outExpo", not "easeOutExpo"). outBack and outElastic are factories there; the defaults are used.
const CURVES: Record<string, EaseFunction> = {
  linear: eases.linear,
  inQuad: eases.inQuad,
  outQuad: eases.outQuad,
  inOutQuad: eases.inOutQuad,
  inCubic: eases.inCubic,
  outCubic: eases.outCubic,
  inOutCubic: eases.inOutCubic,
  inQuart: eases.inQuart,
  outQuart: eases.outQuart,
  inOutQuart: eases.inOutQuart,
  inQuint: eases.inQuint,
  outQuint: eases.outQuint,
  inOutQuint: eases.inOutQuint,
  inSine: eases.inSine,
  outSine: eases.outSine,
  inOutSine: eases.inOutSine,
  inCirc: eases.inCirc,
  outCirc: eases.outCirc,
  inOutCirc: eases.inOutCirc,
  inExpo: eases.inExpo,
  outExpo: eases.outExpo,
  inOutExpo: eases.inOutExpo,
  // Back and elastic curves are factories in Anime.js; the defaults are used, as for outBack and outElastic.
  inBack: eases.inBack(),
  outBack: eases.outBack(),
  inOutBack: eases.inOutBack(),
  inElastic: eases.inElastic(),
  outElastic: eases.outElastic(),
  inOutElastic: eases.inOutElastic(),
  inBounce: eases.inBounce,
  outBounce: eases.outBounce,
  inOutBounce: eases.inOutBounce,
  // A spring settles by its physics, not by the clip length; the clip's own duration stretches it as a curve over 0 to 1.
  spring: spring({ stiffness: 90, damping: 11 }).ease,
};

// The names a motion may use. The validator keeps its own literal list, and a test holds the two equal.
export const EASING_NAMES: readonly string[] = Object.keys(CURVES);

// The easing as a plain function, for Anime.js to use directly instead of resolving the name itself.
export const easingFunction = (name: string): EaseFunction => CURVES[name] ?? CURVES.linear;

const numericArgs = (source: string): number[] | null => {
  const parts = source.split(',').map((part) => Number(part.trim()));
  return parts.every(Number.isFinite) ? parts : null;
};

const animeEase = (name: string): unknown => Object.hasOwn(eases, name) ? (eases as Record<string, unknown>)[name] : undefined;

function stepsEase(rawArgs: string): EaseFunction | undefined {
  const [countRaw, startRaw] = rawArgs.split(',').map((part) => part.trim());
  const count = Number(countRaw);
  if (!Number.isInteger(count) || count < 1) return undefined;
  const fromStart = startRaw === '1' || startRaw === 'true' || startRaw === 'start';
  return steps(count, fromStart);
}

function parameterizedEase(name: string, args: number[]): EaseFunction | undefined {
  if (name === 'cubicBezier' && args.length === 4) return cubicBezier(...args);
  if (name === 'steps' && (args.length === 1 || args.length === 2)) return steps(args[0], Boolean(args[1]));
  if (name === 'spring' && args.length === 4) {
    const [mass, stiffness, damping, velocity] = args;
    return spring({ mass, stiffness, damping, velocity }).ease;
  }
  const factory = animeEase(name);
  const curve = typeof factory === 'function' ? factory(...args) : undefined;
  return typeof curve === 'function' ? curve : undefined;
}

function normalizeEaseAlias(spec: string): string {
  if (spec === 'none') return 'linear';
  if (spec === 'ease') return 'inOutQuad';
  return /^ease(?:InOut|OutIn|In|Out)/.test(spec)
    ? spec.replace(/^ease/, '').replace(/^(In|Out)/, (prefix) => prefix.toLowerCase())
    : spec;
}

function namedEase(raw: string): EaseFunction | undefined {
  const spec = normalizeEaseAlias(raw.trim());
  if (Object.hasOwn(CURVES, spec)) return CURVES[spec];
  const match = /^([A-Za-z][A-Za-z0-9]*)\(([^()]*)\)$/.exec(spec);
  if (match) {
    if (match[1] === 'steps') return stepsEase(match[2]);
    const args = numericArgs(match[2]);
    return args ? parameterizedEase(match[1], args) : undefined;
  }
  const curve = animeEase(spec);
  if (typeof curve !== 'function') return undefined;
  return /^(?:in|out|inOut|outIn)(?:Back|Elastic)?$/.test(spec) ? curve() : curve as EaseFunction;
}

/** Hydrate declarative step easing while keeping lesson files as data. */
export function resolveStepEase(spec: StepEaseSpec): EaseFunction {
  if (typeof spec === 'string') {
    const curve = namedEase(spec);
    if (curve) return curve;
  } else if (spec.kind === 'cubicBezier') return cubicBezier(...spec.points);
  else if (spec.kind === 'steps') return steps(spec.steps, spec.fromStart);
  else if (spec.kind === 'linear') return linear(...spec.stops);
  else if (spec.kind === 'spring') return spring(spec).ease;
  throw new Error('Unknown step easing');
}

export function isValidStepEase(spec: unknown): boolean {
  try {
    const curve = resolveStepEase(spec as StepEaseSpec);
    return [0, 0.5, 1].every((point) => Number.isFinite(curve(point)));
  } catch { return false; }
}

export function easeProgress(easing: string, t: number): number {
  return easingFunction(easing)(Math.min(1, Math.max(0, t)));
}

// The value of one property at progress t: linear interpolation between from and to, after the easing curve.
export function valueAt(motion: Pick<VisualMotionSpec, 'from' | 'to' | 'easing'>, key: string, t: number): number | undefined {
  const from = motion.from[key];
  const to = motion.to[key];
  if (from === undefined || to === undefined) return undefined;
  const eased = easeProgress(motion.easing, t);
  return from + (to - from) * eased;
}
