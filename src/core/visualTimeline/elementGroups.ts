import type { VisualMotionSpec, ClipVisualSpec as VisualSpec } from '../types/visualSpec';

// An object and the parts that belong to it (a node's label, a drawing's decoration) are one group: the owner is the only
// thing on the timeline and the stage, and every edit to it carries its parts along.
export const childrenIds = (spec: VisualSpec, ownerId: string): string[] => spec.elements.filter((element) => element.builder?.parent === ownerId).map((element) => element.id);

export const groupIds = (spec: VisualSpec, ownerId: string): string[] => [ownerId, ...childrenIds(spec, ownerId)];

const isOverlay = (spec: VisualSpec, id: string): boolean => Boolean(spec.elements.find((element) => element.id === id)?.builder?.overlay);

// The elements an effect plays on: the ones it names, and the parts of each. An effect's overlay is reached only when a
// motion names it, so fading an arrow in does not also show the flow drawn on top of it.
export function motionTargets(spec: VisualSpec, motion: VisualMotionSpec): string[] {
  return [...new Set(motion.targets.flatMap((target) => groupIds(spec, target).filter((id) => id === target || !isOverlay(spec, id))))];
}

// The overlays an effect group drew on an owner.
export const overlaysOf = (spec: VisualSpec, group: string): string[] => spec.elements.filter((element) => element.builder?.overlay === group).map((element) => element.id);
