import { isStepSpec } from './visualSpecKind';
import { migrateSpec } from '@core/visualBuilder/specMigrations';
import { validateVisualSpec } from './visualSpecValidation';
import { expandAnimeTweens } from '../../visualTimeline/animeTweens';
import { stepAnimeTweens } from '../../visualBuilder/stepAnimeTweens';
import { CLIP_ELEMENT_KINDS, VISUAL_ELEMENT_KINDS, type ClipVisualSpec, type StepVisualSpec, type VisualSpec, type VisualStepSpec } from '../../types/visualSpec';
import { errorMessage, isRecord } from '../../shared/valueHelpers';

export interface VisualSpecParseResult {
  spec: VisualSpec | null;
  problems: string[];
}

const ELEMENT_KINDS: readonly string[] = VISUAL_ELEMENT_KINDS;

function firstProblem(items: unknown[], check: (item: unknown, index: number) => string | null): string | null {
  for (let index = 0; index < items.length; index += 1) {
    const problem = check(items[index], index);
    if (problem) return problem;
  }
  return null;
}

function childrenProblem(element: Record<string, unknown>, where: string, kinds: readonly string[]): string | null {
  if (element.children === undefined) return null;
  if (!Array.isArray(element.children)) return `${where}.children must be an array`;
  const problem = firstProblem(element.children, (child, index) => elementShapeProblem(child, index, kinds));
  return problem ? `${where}.${problem}` : null;
}

function elementShapeProblem(element: unknown, index: number, kinds = ELEMENT_KINDS): string | null {
  const where = `elements[${index}]`;
  if (!isRecord(element) || typeof element.id !== 'string' || typeof element.kind !== 'string') {
    return `${where} needs string "id" and "kind"`;
  }
  if (!kinds.includes(element.kind)) return `${where}.kind must be one of ${kinds.join(', ')}`;
  if (!isRecord(element.attrs)) return `${where}.attrs must be an object`;
  if (element.style !== undefined && !isRecord(element.style)) return `${where}.style must be an object`;
  return childrenProblem(element, where, kinds);
}

export function tweenShapeProblem(tween: unknown, where: string): string | null {
  if (!isRecord(tween)) return `${where} must be an object`;
  const targetsOk =
    typeof tween.targets === 'string' ||
    (Array.isArray(tween.targets) && tween.targets.every((target) => typeof target === 'string'));
  if (!targetsOk) return `${where}.targets must be a string or an array of strings`;
  if (tween.from !== undefined && !isRecord(tween.from)) return where + '.from must be an object';
  if (!isRecord(tween.params)) return `${where}.params must be an object`;
  return null;
}

function builderProblem(builder: unknown, where: string): string | null {
  if (builder === undefined) return null;
  if (!isRecord(builder)) return where + '.builder must be an object';
  const blocks = builder.blocks;
  if (blocks !== undefined && (!Array.isArray(blocks) || !blocks.every(isRecord))) return where + '.builder.blocks must be a list of blocks';
  return null;
}

const validDuration = (ms: unknown) => typeof ms === 'number' && Number.isFinite(ms) && ms > 0;

function stepShapeProblem(step: unknown, index: number): string | null {
  const where = `steps[${index}]`;
  if (!isRecord(step) || typeof step.id !== 'string') return `${where} needs a string "id"`;
  if (step.durationMs !== undefined && !validDuration(step.durationMs)) return where + ' needs a positive finite durationMs';
  if ([step.title, step.whatChanged, step.why].some((field) => field !== undefined && typeof field !== 'string')) return where + ' needs text fields';
  if ([step.enter, step.exit].some((list) => list !== undefined && (!Array.isArray(list) || !list.every((id) => typeof id === 'string')))) return where + ' needs arrays of ids';
  const builderError = builderProblem(step.builder, where);
  if (builderError) return builderError;
  return stepTweenShape(step, where);
}

function stepTweenShape(step: Record<string, unknown>, where: string): string | null {
  if (step.labels !== undefined && !validStepLabels(step.labels)) return `${where}.labels must name finite millisecond offsets`;
  if (step.tweens === undefined && Array.isArray(step.anime)) return null;
  if (!Array.isArray(step.tweens)) return `${where}.tweens must be an array`;
  return firstProblem(step.tweens, (tween, index) => tweenShapeProblem(tween, `${where}.tweens[${index}]`));
}

export function validStepLabels(value: unknown): boolean {
  return isRecord(value) && Object.entries(value).every(([name, time]) =>
    /^[A-Za-z][\w-]*$/.test(name) && typeof time === 'number' && Number.isFinite(time) && time >= 0);
}

function withoutAnime<T extends object>(input: T): Omit<T, 'anime'> {
  const copy: T & { anime?: unknown } = { ...input };
  delete copy.anime;
  return copy;
}

function pipelineShapeProblem(pipeline: unknown): string | null {
  if (pipeline === undefined) return null;
  if (!isRecord(pipeline) || !Array.isArray(pipeline.stages)) return 'pipeline must be an object with an array "stages"';
  const bad = pipeline.stages.findIndex((stage) => !isRecord(stage) || typeof stage.id !== 'string');
  return bad === -1 ? null : `pipeline.stages[${bad}] needs a string "id"`;
}

function clipShapeProblem(value: Record<string, unknown>): string | null {
  if (!Array.isArray(value.elements) || !Array.isArray(value.motions) || !Array.isArray(value.narrations)) {
    return 'Spec needs array "elements", "motions" and "narrations"';
  }
  if (value.elements.some((el) => isRecord(el) && !isRecord(el.timing))) return 'Clip elements need timing';
  if (value.motions.some((m) => !isRecord(m) || !Array.isArray(m.targets) || !isRecord(m.from) || !isRecord(m.to) || !isRecord(m.timing))) return 'Invalid motion';
  if (value.narrations.some((n) => !isRecord(n) || typeof n.text !== 'string' || !isRecord(n.timing))) return 'Invalid narration';
  return firstProblem(value.elements, (element, index) => elementShapeProblem(element, index, CLIP_ELEMENT_KINDS));
}

function stepListProblem(value: Record<string, unknown>): string | null {
  if ('motions' in value || 'narrations' in value) return 'Use steps or clips, never both';
  if (!Array.isArray(value.elements) || !Array.isArray(value.steps)) return 'Spec needs array "elements"';
  if (value.lessonTweens !== undefined) {
    if (!Array.isArray(value.lessonTweens)) return 'lessonTweens must be a list';
    const problem = firstProblem(value.lessonTweens, (tween, i) => tweenShapeProblem(tween, 'lessonTweens[' + i + ']'));
    if (problem) return problem;
  }
  return firstProblem(value.elements, elementShapeProblem) ?? firstProblem(value.steps, stepShapeProblem) ?? pipelineShapeProblem(value.pipeline);
}

function shapeProblem(value: unknown): string | null {
  if (!isRecord(value)) return 'Spec must be a JSON object';
  if (typeof value.id !== 'string' || typeof value.viewBox !== 'string') return 'Spec needs string "id" and "viewBox"';
  if (isStepSpec(value)) return stepListProblem(value);
  if ('steps' in value) return 'steps must be an array';
  return clipShapeProblem(value);
}

export function checkVisualSpec(input: unknown): VisualSpecParseResult {
  if (isStepSpec(input)) {
    const shapeError = shapeProblem(input);
    if (shapeError) return { spec: null, problems: [shapeError] };
    const raw = input as StepVisualSpec & { anime?: unknown };
    const drawing = { ...raw, elements: raw.elements.map((element) => ({ ...element, timing: { startTime: 0, duration: 600 } })), motions: [], narrations: [] } as ClipVisualSpec;
    const problems: string[] = [];
    const steps = raw.steps.map((step) => {
      if (!isRecord(step) || step.anime === undefined) return step;
      const free = stepAnimeTweens(drawing, step.anime, step.durationMs ?? 1000);
      problems.push(...free.problems);
      return { ...withoutAnime<VisualStepSpec>(step), tweens: [...(step.tweens ?? []), ...free.tweens] };
    });
    const lessonEnd = steps.reduce((sum, step) => sum + (step.durationMs ?? 1000), 0);
    const free = raw.anime === undefined ? { tweens: [], problems: [] } : stepAnimeTweens(drawing, raw.anime, lessonEnd);
    problems.push(...free.problems);
    const rest = withoutAnime(raw);
    const value = { ...rest, steps, ...(free.tweens.length ? { lessonTweens: [...(raw.lessonTweens ?? []), ...free.tweens] } : {}) };
    const problem = shapeProblem(value);
    if (problem) return { spec: null, problems: [...problems, problem] };
    const spec = migrateSpec(value as VisualSpec);
    return { spec, problems: [...problems, ...validateVisualSpec(spec)] };
  }
  const expanded = expandAnimeTweens(input);
  if (expanded.problems.length > 0) return { spec: null, problems: expanded.problems };
  const value = expanded.value;
  const problem = shapeProblem(value);
  if (problem) return { spec: null, problems: [problem] };
  const spec = migrateSpec(value as VisualSpec);
  return { spec, problems: validateVisualSpec(spec) };
}

export function parseVisualSpecJson(text: string): VisualSpecParseResult {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { spec: null, problems: [`Invalid JSON: ${errorMessage(error)}`] };
  }
  return checkVisualSpec(unwrapSpec(value));
}

// A lesson saved inside another file (a topic's model, an MCP call's spec) opens as the lesson it holds.
function unwrapSpec(value: unknown): unknown {
  if (!isRecord(value) || Array.isArray(value.elements)) return value;
  const inner = [value.model, value.spec, value.visual].find((candidate) => isRecord(candidate) && Array.isArray(candidate.elements));
  return inner ?? value;
}

export function serializeVisualSpec(spec: VisualSpec): string {
  return JSON.stringify(spec, null, 2);
}
