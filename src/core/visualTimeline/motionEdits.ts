import type { VisualMotionSpec, ClipVisualSpec as VisualSpec } from '../types/visualSpec';
import { validateVisualSpec } from '../validation/visualSpec/visualSpecValidation';
import { isRecord } from '../shared/valueHelpers';

// The Advanced editor works on whole motion entries, so fields it does not model (an Anime.js payload from an agent) survive a round trip.
export type MotionJsonError = 'json' | 'list' | 'shape' | 'duplicate';
export type MotionJsonResult = { spec: VisualSpec } | { error: MotionJsonError } | { problems: string[] };

export const motionsOf = (spec: VisualSpec, elementId: string): VisualMotionSpec[] => spec.motions.filter((motion) => motion.targets.includes(elementId));

// The structure the validator reads without guarding; anything missing here would crash it rather than be reported.
const hasMotionShape = (value: unknown): boolean => isRecord(value)
  && typeof value.id === 'string'
  && Array.isArray(value.targets)
  && isRecord(value.from)
  && isRecord(value.to)
  && typeof value.easing === 'string'
  && isRecord(value.timing);

// Replaces the motions on one object with the edited list. Nothing is written unless the list is well formed, its ids are
// unique, and the validator finds no problem in the edited motions. Motions on other objects keep their place.
export function replaceMotionsJson(spec: VisualSpec, elementId: string, text: string): MotionJsonResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: 'json' };
  }
  if (!Array.isArray(parsed)) return { error: 'list' };
  if (!parsed.every(hasMotionShape)) return { error: 'shape' };
  const edited = parsed as VisualMotionSpec[];
  const current = new Set(motionsOf(spec, elementId).map((motion) => motion.id));
  const kept = spec.motions.filter((motion) => !current.has(motion.id));
  const keptIds = new Set(kept.map((motion) => motion.id));
  const editedIds = new Set(edited.map((motion) => motion.id));
  if (editedIds.size !== edited.length || edited.some((motion) => keptIds.has(motion.id))) return { error: 'duplicate' };

  // The edited motions take the place of this object's first motion, so the list keeps its order in the lesson.
  const firstAt = spec.motions.findIndex((motion) => current.has(motion.id));
  const motions = firstAt < 0 ? [...spec.motions, ...edited] : [
    ...spec.motions.slice(0, firstAt).filter((motion) => !current.has(motion.id)),
    ...edited,
    ...spec.motions.slice(firstAt).filter((motion) => !current.has(motion.id)),
  ];
  const candidate: VisualSpec = { ...spec, motions };
  const problems = validateVisualSpec(candidate).filter((problem) => [...editedIds].some((id) => problem.startsWith(`motion "${id}"`)));
  if (problems.length > 0) return { problems };
  return { spec: candidate };
}
