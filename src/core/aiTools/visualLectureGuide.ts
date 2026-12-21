import { VISUAL_ELEMENT_KINDS } from '../types/visualSpec';

export const VISUAL_SPEC_DESCRIPTION = 'Native VisualSpec (SVG and Anime.js timeline).';

export function visualLectureGuide(storyboardAvailable = false): string {
  const mode = storyboardAvailable ? 'Mode: storyboard preset for structured algorithms or native spec for custom layout and choreography. ' : '';
  return [
    'Author new animated lectures with spec: {id, viewBox, elements, steps, lessonTweens?}.',
    'Clarify first: before calling upsert_animated_lecture for a new or ambiguous request, ask 2–4 concise questions in one labeled message (one if only one detail is missing). Ask only what is missing and wait for confirmation before authoring or saving.',
    mode + 'Confirm the exact input/example and concept or invariant. Offer near-black and four-channel live motion as defaults; invite changes to layout, motion, highlights, caption tone, or step pace in one reply.',
    'Proceed directly if mode, input, and goal are explicit, or if the user explicitly requests autonomous authoring; apply defaults for unspecified style.',
    'Color: pure black stage (#000000) with high-contrast text in #ffffff or var(--color-ink); no dark-on-dark or low-contrast pairs (yellow on gray). Give each group its own hue. One uniform active color (amber) per transition; reset finished edges to muted gray. Teal/green only for final/accepting states (incl. inner rings), coral for rejection.',
    'Scale & composition: fill 75–85% of viewBox, mostly 2D; forbid heavy boxed filler and plain rectangles: build real shapes (paths, lenses, rings, arrowhead markers, icons). Layer translucent fills (fillOpacity 0.16–0.24) with strokeDasharray overlays and <defs> gradients + feGaussianBlur glows; 3D/pseudo-3D only when depth clarifies.',
    'Center every label: use the shape center with textAnchor="middle" and dominantBaseline="central", or kind "math" sized to the shape; add paintOrder "stroke" halos or dark pills. Type: 22–28 for titles/explanations, 18–22 for code/captions, never 14.',
    'Stage chrome: compact top legend and phase/step bar outside the diagram. Side space may hold a code/terminal panel (dark surface, window dots, highlight cursor advancing per step).',
    'Bottom caption dock: one concise explanation line per step in a slim bottom strip sized to its text, left accent border tinted to the active state (amber), accept/done (teal), or reject/contradiction (coral). Cross-fade the line or pulse its accent.',
    'Safe frame: keep shapes, labels, and strokes 7% inside the side/top viewBox edges; reserve the bottom 15% for captions. Check groups, poses, tween endpoints, and camera viewBox.',
    'Group spacing: center split groups as a whole, even gaps inside, a modest gap or divider between.',
    'Pacing: 5–8 clear steps for a process, 3–6 seconds per step. Most tweens run 400–1200 ms with outQuad or inOutQuad, spread across durationMs with no dead pauses.',
    'Live steps: carry the scene forward. Choreograph four channels on a shared beat using step labels or aligned offsets:',
    'Cursor/token progression: slide pointers or tokens across slots or indices. Lift and settle items; group labels with their shapes. Fade tokens out on arrival.',
    'Edge travel/pulse: moving marker or advancing stroke; follow curves via motionPath or 5+ sampled points. Cursor first, then light the edge as the token starts. Use a dashed reject cue for skipped edges.',
    'Focus vs. dimming: keep inactive context visible with a gentle opacity or stroke change; reset old highlights so the last step stresses the right element.',
    'Synchronized state cues: change the glow, status badge, and caption accent on the action beat. Tie every tween to an action; avoid static slides, abrupt cuts, and random jitter.',
    'Elements: {id, kind, attrs, style?, content?, children?}. Kinds: ' + VISUAL_ELEMENT_KINDS.join(', ') + '. Use finite coordinates, stable IDs, and children for groups, gradients, filters, markers.',
    'Clip specs (motions/narrations instead of steps): every clip elements[i] entry requires a timing object (for example { "at": 0 }).',
    'Math: kind "math" with {x, y, width, height} and "$...$" for every symbol, variable, set, relation, or formula (X, q_0, panels too); kind "text" is plain text only. Use \\texttt{} or \\textbf{}, never \\" in \\text{}; anchor formulas to their subject.',
    'Steps: {id, title?, whatChanged?, why?, durationMs?, enter?, exit?, labels?, tweens}. Tween: {targets, params, from?, at?, stagger?, motionPath?, morphTo?, drawable?, splitText?, scrambleText?, countTo?}.',
    'Timing is in milliseconds: offset, step label, or "<<+=150"; lessonTweens use the lesson clock. Params allow [from,to], keyframes, loop, ease or spring, stagger {each, from}, motionPath {d} or {along}, drawable:[0,1], targets "stage" for viewBox pans.',
    'Guardrails & self-audit: errors block empty or out-of-bounds specs, missing anchors, bad contrast, and \\" in \\text{}; style hints return as audit.styleWarnings. Include a concise self-audit summary (steps/nodes/edges, contrast, bounds, anchors).',
  ].join('\n');
}
