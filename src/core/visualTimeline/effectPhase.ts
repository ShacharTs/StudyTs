export type EffectPhase = 'in' | 'out' | 'loop';

export const EFFECT_PHASES: readonly EffectPhase[] = ['in', 'out', 'loop'];

// Effects that keep going or repeat their motion; everything else is judged by its name.
const LOOPING = new Set(['flow', 'spark', 'frame', 'glow', 'pulse', 'bounce', 'spin']);
const LEAVING = new Set(['remove', 'fadeOut', 'shrink']);

// Which moment of an object's life an effect belongs to. Derived from the effect id, so nothing extra is saved in a lesson;
// anything that is neither leaving nor looping counts as an entrance.
export function effectPhase(id: string): EffectPhase {
  // Ready-made movements are stored as preset-fadeOut and the like; the prefix is not part of the name.
  const name = (id.split('/').pop() ?? id).replace(/^preset-/, '');
  if (LEAVING.has(name) || /(^|[-_ ])out($|[-_ ])/i.test(name)) return 'out';
  if (LOOPING.has(name) || /loop/i.test(name)) return 'loop';
  return 'in';
}
