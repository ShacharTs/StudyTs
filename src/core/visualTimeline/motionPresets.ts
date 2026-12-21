import type { KNOWN_EASINGS } from '../validation/visualSpec/visualSpecValidation';

// A ready-made motion the inspector offers. It only names properties from the animatable registry, so adding a preset
// (a spin, a colour change, a spring pop) is one more row here and never a change to the engine.
export interface MotionPreset {
  effect: string;
  /** i18n key of the button label, in the visualAuthoring catalogue. */
  labelKey: string;
  from: Record<string, number>;
  to: Record<string, number>;
  easing: (typeof KNOWN_EASINGS)[number];
  durationSec: number;
}

const SLIDE_X = 80;
const SLIDE_Y = 60;

const preset = (effect: string, labelName: string, from: Record<string, number>, to: Record<string, number>): MotionPreset => ({
  effect,
  labelKey: `visualAuthoring.studio.preset${labelName}`,
  from,
  to,
  easing: 'outCubic',
  durationSec: 1,
});

// D-06: the first ten. Growing to fifty later means adding rows, not changing code.
export const MOTION_PRESETS: readonly MotionPreset[] = [
  preset('fadeIn', 'FadeIn', { opacity: 0 }, { opacity: 1 }),
  preset('fadeOut', 'FadeOut', { opacity: 1 }, { opacity: 0 }),
  preset('grow', 'Grow', { scale: 0.5 }, { scale: 1 }),
  preset('shrink', 'Shrink', { scale: 1 }, { scale: 0.5 }),
  preset('slideLeft', 'SlideLeft', { x: 0 }, { x: -SLIDE_X }),
  preset('slideRight', 'SlideRight', { x: 0 }, { x: SLIDE_X }),
  preset('slideUp', 'SlideUp', { y: 0 }, { y: -SLIDE_Y }),
  preset('slideDown', 'SlideDown', { y: 0 }, { y: SLIDE_Y }),
  preset('spin', 'Spin', { rotate: 0 }, { rotate: 360 }),
  // Links are drawn by sliding a unit dash offset to zero.
  preset('draw', 'Draw', { strokeDashoffset: 1 }, { strokeDashoffset: 0 }),
];
