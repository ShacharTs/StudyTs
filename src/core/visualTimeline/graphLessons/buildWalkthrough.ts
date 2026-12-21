import { STAGE_THEME_HEX } from '../../theme/documentColours';
import { parseViewBox } from '../../shared/stageSize';
import type { ClipVisualElementSpec as VisualElementSpec, VisualMotionSpec, ClipVisualSpec as VisualSpec } from '../../types/visualSpec';
import { elementBox } from '../../visualBuilder/builderGeometry';
import { createLabel } from '../../visualBuilder/shapeCatalog';
import { lessonLengthOf } from '../clipTime';
import { freshId } from '../clipEdits';
import { applyEffect, ownColour, tintValues } from '../effectCatalog';
import { groupIds } from '../elementGroups';
import { runAutomaton } from './automatonRun';
import { runGraphSearch, type GraphSearch, type SearchEvent } from './graphSearch';
import { stageGraph, type StageGraph } from './stageGraph';
import { spokenSeconds } from '../spokenLength';

// What to animate: a search on the drawn graph, a word read by the drawn automaton, or a proof written line by line.
export type WalkthroughRequest =
  | { kind: 'search'; search: GraphSearch; start: string }
  | { kind: 'automaton'; start: string; word: string; accepting: string[] }
  | { kind: 'proof'; title?: string; lines: Array<{ text: string; say?: string }> };

export interface WalkthroughOptions {
  /** Where on the lesson clock it begins; the lesson's end by default, so it plays after what is there. */
  startSec?: number;
  /** The shortest a step lasts. A step whose line takes longer to read aloud lasts as long as the voice does. */
  stepSec?: number;
}

export const DEFAULT_STEP_SECONDS = 3;
const MIN_STEP_SECONDS = 1.5;
const LONGEST_LINE_SECONDS = 10;

// The colours of a run, as the walkthroughs before the redesign used them.
const COLOUR = { current: STAGE_THEME_HEX['--viz-orange'], waiting: STAGE_THEME_HEX['--viz-purple'], done: STAGE_THEME_HEX['--accent-green'], rejected: STAGE_THEME_HEX['--accent-danger'] };

// The lesson as it grows, with the clock of the walkthrough and the colour each object wears now.
interface Run {
  spec: VisualSpec;
  at: number;
  step: number;
  colours: Map<string, string>;
}

const elementOf = (run: Run, id: string): VisualElementSpec | undefined => run.spec.elements.find((element) => element.id === id);

function addMotion(run: Run, motion: Omit<VisualMotionSpec, 'id'>): void {
  run.spec = { ...run.spec, motions: [...run.spec.motions, { ...motion, id: freshId(run.spec, 'motion') }] };
}

// A colour change that starts from the colour the object wears at that moment, so a second change never jumps back.
function tint(run: Run, id: string, hex: string, at: number, effect: string): void {
  const element = elementOf(run, id);
  if (!element) return;
  const from = run.colours.get(id) ?? ownColour(element);
  if (from === hex) return;
  const values = tintValues(element, from, hex);
  addMotion(run, { targets: [id], effect, from: values.from, to: values.to, easing: 'outQuad', timing: { startTime: at, duration: 0.8 }, group: freshId(run.spec, effect) });
  run.colours.set(id, hex);
}

const effect = (run: Run, effectId: string, target: string, at: number, seconds?: number): void => {
  run.spec = applyEffect(run.spec, effectId, target, at, seconds);
};

// A step's line, and the step's length: never shorter than the voice reading it, or the voice was cut mid-sentence.
function say(run: Run, text: string, at: number, seconds: number): number {
  const length = Math.max(seconds, spokenSeconds(text));
  if (text.trim() === '') return seconds;
  run.spec = { ...run.spec, narrations: [...run.spec.narrations, { id: freshId(run.spec, 'narration'), text, timing: { startTime: at, duration: length } }] };
  return length;
}

// What each colour means, in a corner of the stage for the whole run: without it a viewer saw nodes change colour and
// had to guess why.
const LEGEND_WIDTH = 150;
const overlapsBox = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

// The top corner the legend takes: the right one, or the left one when something there is on the stage during the run
// (a title in a right-to-left lesson, a node near the corner).
function legendLeft(run: Run, rows: number, seconds: number): number {
  const stage = parseViewBox(run.spec.viewBox);
  const right = { x: stage.w - LEGEND_WIDTH - 16, y: 12, w: LEGEND_WIDTH, h: rows * 26 + 8 };
  const during = run.spec.elements.filter((element) => element.timing.startTime < run.at + seconds && element.timing.startTime + element.timing.duration > run.at && !element.builder?.overlay);
  return during.some((element) => overlapsBox(elementBox(element), right)) ? 16 : right.x;
}

function addLegend(run: Run, entries: Array<[string, string]>, seconds: number): void {
  const width = LEGEND_WIDTH;
  const left = legendLeft(run, entries.length, seconds);
  entries.forEach(([hex, words], index) => {
    const y = 16 + index * 26;
    const dot: VisualElementSpec = { id: freshId(run.spec, 'legend-dot'), kind: 'circle', attrs: { cx: left + 8, cy: y + 11, r: 7 }, style: { fill: hex, fillOpacity: 0.35, stroke: hex, strokeWidth: 2 }, builder: { shape: 'circle', name: `legend ${words}` }, timing: { startTime: run.at, duration: seconds } };
    run.spec = { ...run.spec, elements: [...run.spec.elements, dot] };
    addWords(run, words, { x: left + 22, y, w: width - 22, h: 22 }, run.at, seconds, '0.85rem', 'left');
  });
}

// A line of words on the stage for one window of time (the queue, the input word, one line of a proof).
function addWords(run: Run, content: string, box: { x: number; y: number; w: number; h: number }, at: number, seconds: number, size = '1.1rem', align?: 'left'): string {
  const id = freshId(run.spec, 'walk-text');
  const element: VisualElementSpec = { id, kind: 'math', attrs: { x: box.x, y: box.y, width: box.w, height: box.h }, content, style: { color: 'var(--text-primary)', '--label-size': size, ...(align && { '--label-justify': 'flex-start' }) }, builder: { shape: 'text', name: content.slice(0, 32) }, timing: { startTime: at, duration: seconds } };
  run.spec = { ...run.spec, elements: [...run.spec.elements, element] };
  return id;
}

// The drawing must stay on the stage for the whole walkthrough: each object it uses is lengthened to its end.
function holdUntil(spec: VisualSpec, ids: readonly string[], end: number): VisualSpec {
  const held = new Set(ids.flatMap((id) => groupIds(spec, id)));
  return {
    ...spec,
    elements: spec.elements.map((element) => {
      if (!held.has(element.id) || element.timing.toEnd) return element;
      const { startTime, duration } = element.timing;
      return startTime + duration >= end ? element : { ...element, timing: { startTime, duration: end - startTime } };
    }),
  };
}

// Where the queue line or the tape goes: under the drawing, above the caption band the player keeps for subtitles; above
// the drawing when it reaches that band, so the line never covers the caption or the nodes.
const CAPTION_BAND = 0.12;
const LINE_ROOM = 44;
function lowerBand(spec: VisualSpec, graph: StageGraph, room = LINE_ROOM): { top: number; width: number } {
  const stage = parseViewBox(spec.viewBox);
  // Edges count too: a curved edge dips below its nodes, and the line under the drawing sat on it.
  const boxes = [...graph.vertices, ...graph.edges].flatMap((part) => {
    const element = spec.elements.find((candidate) => candidate.id === part.id);
    return element ? [elementBox(element)] : [];
  });
  const bottom = Math.max(0, ...boxes.map((box) => box.y + box.h));
  const top = Math.min(stage.h, ...boxes.map((box) => box.y));
  const floor = stage.h * (1 - CAPTION_BAND) - room;
  if (bottom + 22 <= floor) return { top: bottom + 22, width: stage.w };
  return { top: Math.max(12, Math.min(floor, top - room)), width: stage.w };
}

// `waiting` names the purple nodes in the legend; `line` heads the row of waiting nodes under the drawing.
const SEARCH_WORDS: Record<GraphSearch, { name: string; frontier: string; waiting: string; line: string; intro: string }> = {
  bfs: { name: 'BFS', frontier: 'queue', waiting: 'In the queue', line: 'Queue, front first', intro: 'Breadth-first search visits nodes level by level, using a queue.' },
  dfs: { name: 'DFS', frontier: 'stack', waiting: 'On the stack', line: 'Stack, top first', intro: 'Depth-first search goes as deep as it can, using a stack.' },
  dijkstra: { name: 'Dijkstra', frontier: 'list', waiting: 'Found, not final', line: 'Next by distance', intro: 'Dijkstra always takes the closest node that is not final yet.' },
  prim: { name: 'Prim', frontier: 'list', waiting: 'Can be reached', line: 'Next by edge weight', intro: 'Prim grows a tree by adding the lightest edge to a new node.' },
};

const frontierLine = (search: GraphSearch, frontier: string[]): string => `${SEARCH_WORDS[search].line}:  ${frontier.length > 0 ? frontier.join('  ·  ') : 'empty'}`;

interface SearchContext {
  graph: StageGraph;
  search: GraphSearch;
  band: { top: number; width: number };
  current: { id: string | null };
  labelOf: (id: string) => string;
}

// The visual change of a step plays in its first moments, the same in every step, so the eye knows where to look; the
// rest of the step is for the voice. A token takes this long to ride an edge.
const RIDE_SECONDS = 1.2;

// A node is found: a token rides the edge to it and it joins the frontier (purple).
function discoverStep(run: Run, context: SearchContext, event: Extract<SearchEvent, { type: 'discover' }>): number {
  const { labelOf, search } = context;
  effect(run, 'travel', event.edge, run.at, RIDE_SECONDS);
  tint(run, event.vertex, COLOUR.waiting, run.at + RIDE_SECONDS, 'tint-purple');
  const cost = search === 'dijkstra' ? `, distance ${event.distance}` : search === 'prim' ? `, edge weight ${event.distance}` : '';
  return say(run, `${labelOf(event.via)} finds ${labelOf(event.vertex)}${cost}.`, run.at, run.step);
}

// A node is taken from the frontier: the last one is done (green), this one is current (orange), and the edge that
// reached it stays lit, so the search tree grows on the drawing.
function visitStep(run: Run, context: SearchContext, event: Extract<SearchEvent, { type: 'visit' }>): number {
  const { current, labelOf } = context;
  if (current.id && current.id !== event.vertex) tint(run, current.id, COLOUR.done, run.at, 'tint-green');
  if (event.edge) effect(run, 'trace', event.edge, run.at, RIDE_SECONDS);
  tint(run, event.vertex, COLOUR.current, run.at + 0.4, 'tint-orange');
  effect(run, 'pulse', event.vertex, run.at + 0.6);
  current.id = event.vertex;
  return say(run, `Take ${labelOf(event.vertex)} from the ${SEARCH_WORDS[context.search].frontier}.`, run.at, run.step);
}

function searchStep(run: Run, context: SearchContext, event: SearchEvent): number {
  if (event.type === 'start') {
    tint(run, event.vertex, COLOUR.current, run.at, 'tint-orange');
    effect(run, 'pulse', event.vertex, run.at + 0.3);
    context.current.id = event.vertex;
    return say(run, `${SEARCH_WORDS[context.search].intro} Start at ${context.labelOf(event.vertex)}.`, run.at, run.step);
  }
  const length = event.type === 'discover' ? discoverStep(run, context, event) : visitStep(run, context, event);
  addWords(run, frontierLine(context.search, event.frontier), { x: 30, y: context.band.top, w: context.band.width - 60, h: 34 }, run.at, length);
  return length;
}

function buildSearch(spec: VisualSpec, request: Extract<WalkthroughRequest, { kind: 'search' }>, run: Run): void {
  const graph = stageGraph(spec);
  const events = runGraphSearch(graph, request.search, request.start);
  const labelOf = (id: string) => graph.vertices.find((vertex) => vertex.id === id)?.label ?? id;
  const context: SearchContext = { graph, search: request.search, band: lowerBand(spec, graph), current: { id: null }, labelOf };
  const legendFrom = run.at;
  for (const event of events) run.at += searchStep(run, context, event);
  if (context.current.id) tint(run, context.current.id, COLOUR.done, run.at, 'tint-green');
  const order = events.flatMap((event) => (event.type === 'visit' ? [labelOf(event.vertex)] : []));
  const last = say(run, `${SEARCH_WORDS[request.search].name} is done. The visit order is ${order.join(', ')}.`, run.at, run.step);
  const result = addWords(run, `Visit order:  ${order.join('  →  ')}`, { x: 30, y: context.band.top, w: context.band.width - 60, h: 34 }, run.at, last);
  effect(run, 'reveal', result, run.at);
  run.at += last;
  const legendRun = { ...run, at: legendFrom };
  addLegend(legendRun, [[COLOUR.current, 'Current'], [COLOUR.waiting, SEARCH_WORDS[request.search].waiting], [COLOUR.done, 'Done']], run.at - legendFrom);
  run.spec = legendRun.spec;
}

const CELL = 44;
// The input word sits just above the cells and the cells under it, all above the caption band.
const TAPE_ROOM = 30 + CELL + 6;

// The tape under the automaton: one box per symbol with the symbol in it, all grouped so they move together.
function addTape(run: Run, word: string, band: { top: number; width: number }): { cells: string[]; cursor: string; left: number } {
  const left = Math.max(20, (band.width - word.length * CELL) / 2);
  const top = band.top + 30;
  const group = freshId(run.spec, 'tape');
  const end = run.at + (word.length + 3) * (run.step + LONGEST_LINE_SECONDS);
  const cells = [...word].map((symbol, index) => {
    const id = freshId(run.spec, 'tape-cell');
    const box = { x: left + index * CELL, y: top, w: CELL, h: CELL };
    const cell: VisualElementSpec = { id, kind: 'rect', attrs: { x: box.x, y: box.y, width: CELL, height: CELL, rx: 6 }, style: { fill: 'var(--viz-blue)', fillOpacity: 0.15, stroke: 'var(--viz-blue)', strokeWidth: 2 }, builder: { shape: 'box', group, name: `tape ${index + 1}` }, timing: { startTime: run.at, duration: end - run.at } };
    const label = createLabel(id, box, symbol);
    run.spec = { ...run.spec, elements: [...run.spec.elements, cell, { ...label, id: `${id}-label`, builder: { ...label.builder, group }, timing: cell.timing }] };
    return id;
  });
  const cursor = freshId(run.spec, 'tape-head');
  run.spec = { ...run.spec, elements: [...run.spec.elements, { id: cursor, kind: 'rect', attrs: { x: left - 3, y: top - 3, width: CELL + 6, height: CELL + 6, rx: 8 }, style: { fill: 'none', stroke: 'var(--viz-orange)', strokeWidth: 3 }, builder: { shape: 'box', group, name: 'read head' }, timing: { startTime: run.at, duration: end - run.at } }] };
  addWords(run, `Input word w = ${word}`, { x: 30, y: band.top - 8, w: band.width - 60, h: 32 }, run.at, end - run.at, '1rem');
  return { cells, cursor, left };
}

function buildAutomaton(spec: VisualSpec, request: Extract<WalkthroughRequest, { kind: 'automaton' }>, run: Run): void {
  const graph = stageGraph(spec);
  const labelOf = (id: string | null) => (id ? graph.vertices.find((vertex) => vertex.id === id)?.label ?? id : '');
  const result = runAutomaton(graph, request.start, request.word, request.accepting);
  const tape = addTape(run, request.word, lowerBand(spec, graph, TAPE_ROOM));
  const legendFrom = run.at;
  tint(run, request.start, COLOUR.current, run.at, 'tint-orange');
  run.at += say(run, `Read the word ${request.word || 'ε'} one symbol at a time, starting in ${labelOf(request.start)}.`, run.at, run.step);
  result.moves.forEach((move, index) => {
    const at = run.at;
    let length: number;
    if (index > 0) addMotion(run, { targets: [tape.cursor], effect: 'move', from: { x: (index - 1) * CELL, y: 0 }, to: { x: index * CELL, y: 0 }, easing: 'outCubic', timing: { startTime: at, duration: 0.6 }, group: freshId(run.spec, 'move') });
    tint(run, tape.cells[index], COLOUR.current, at, 'tint-orange');
    if (!move.edge || !move.to) {
      tint(run, move.from, COLOUR.rejected, at + 0.6, 'tint-red');
      effect(run, 'shake', move.from, at + 1.4);
      length = say(run, `In ${labelOf(move.from)} there is no arrow for ${move.symbol}: the run is stuck, so the word is rejected.`, at, run.step);
    } else {
      effect(run, 'travel', move.edge, at + 0.6, RIDE_SECONDS);
      if (move.to !== move.from) tint(run, move.from, STAGE_THEME_HEX['--viz-blue'], at + 0.6, 'tint-blue');
      tint(run, move.to, COLOUR.current, at + 0.6 + RIDE_SECONDS, 'tint-orange');
      length = say(run, `Read ${move.symbol}: ${labelOf(move.from)} goes to ${labelOf(move.to)}.`, at, run.step);
    }
    tint(run, tape.cells[index], COLOUR.done, at + 0.6 + RIDE_SECONDS + 0.2, 'tint-green');
    run.at += length;
  });
  const end = result.end;
  if (end && result.moves.every((move) => move.to)) {
    tint(run, end, result.accepted ? COLOUR.done : COLOUR.rejected, run.at, result.accepted ? 'tint-green' : 'tint-red');
    effect(run, result.accepted ? 'heartbeat' : 'shake', end, run.at + 0.8);
    run.at += say(run, result.accepted ? `The word ends in ${labelOf(end)}, an accepting state, so it is accepted.` : `The word ends in ${labelOf(end)}, which does not accept, so it is rejected.`, run.at, run.step);
  }
  const legendRun = { ...run, at: legendFrom };
  addLegend(legendRun, [[COLOUR.current, 'Current state'], [COLOUR.done, 'Read / accepted'], [COLOUR.rejected, 'Rejected']], run.at - legendFrom);
  run.spec = legendRun.spec;
}

function buildProof(request: Extract<WalkthroughRequest, { kind: 'proof' }>, run: Run): void {
  const stage = parseViewBox(run.spec.viewBox);
  const lines = request.lines.filter((line) => line.text.trim() !== '');
  const top = request.title ? 70 : 30;
  const height = Math.min(48, (stage.h - top - 30) / Math.max(1, lines.length + 1));
  const end = run.at + (lines.length + 2) * (run.step + LONGEST_LINE_SECONDS);
  if (request.title) {
    const title = addWords(run, request.title, { x: 40, y: 18, w: stage.w - 80, h: 44 }, run.at, end - run.at, '1.6rem');
    effect(run, 'reveal', title, run.at);
    run.at += say(run, request.title, run.at, run.step);
  }
  const ids: string[] = [];
  lines.forEach((line, index) => {
    const id = addWords(run, line.text, { x: 60, y: top + index * height, w: stage.w - 120, h: height - 6 }, run.at, end - run.at);
    effect(run, 'reveal', id, run.at, 0.8);
    effect(run, 'pulse', id, run.at + 0.8);
    const previous = ids.at(-1);
    if (previous) addMotion(run, { targets: [previous], effect: 'fade', from: { opacity: 1 }, to: { opacity: 0.55 }, easing: 'outQuad', timing: { startTime: run.at, duration: 0.6 }, group: freshId(run.spec, 'fade') });
    ids.push(id);
    run.at += say(run, line.say ?? line.text, run.at, run.step);
  });
  const qed = addWords(run, '∎', { x: stage.w - 100, y: top + lines.length * height, w: 60, h: 40 }, run.at, end - run.at, '1.6rem');
  effect(run, 'popIn', qed, run.at);
  ids.forEach((id) => addMotion(run, { targets: [id], effect: 'calm', from: { opacity: 0.55 }, to: { opacity: 1 }, easing: 'outQuad', timing: { startTime: run.at, duration: 0.6 }, group: freshId(run.spec, 'calm') }));
  run.at += say(run, 'That completes the proof.', run.at, run.step);
}

// Writes a whole walkthrough onto the lesson as ordinary clips (colour changes, traces, tokens, words and narration), so
// every part of it can be edited by hand afterwards. Returns the lesson unchanged when there is nothing to run.
export function buildWalkthrough(spec: VisualSpec, request: WalkthroughRequest, options: WalkthroughOptions = {}): VisualSpec {
  const startSec = options.startSec ?? lessonLengthOf(spec);
  const step = Math.max(MIN_STEP_SECONDS, options.stepSec ?? DEFAULT_STEP_SECONDS);
  const graph = stageGraph(spec);
  const ids = graph.vertices.map((vertex) => vertex.id).concat(graph.edges.map((edge) => edge.id));
  // The drawing is held on the stage first, with room for the longest run, so every effect fits inside its object.
  const roughSteps = request.kind === 'proof' ? request.lines.length + 3 : request.kind === 'automaton' ? request.word.length + 3 : 2 * graph.vertices.length + 3;
  // A step lasts as long as its line takes to read, so the hold allows for long lines; it is trimmed to the run after.
  const roughEnd = startSec + roughSteps * (step + LONGEST_LINE_SECONDS);
  const known = new Set(spec.elements.map((element) => element.id));
  const run: Run = { spec: holdUntil(spec, ids, roughEnd), at: startSec, step, colours: new Map() };
  if (request.kind === 'search') buildSearch(spec, request, run);
  else if (request.kind === 'automaton') buildAutomaton(spec, request, run);
  else buildProof(request, run);
  if (run.at === startSec) return spec;
  // Words and the tape added for the whole run were made long enough for any run; they end with it.
  const added = run.spec.elements.filter((element) => !known.has(element.id) && element.timing.startTime + element.timing.duration > run.at);
  const ended = { ...run.spec, elements: run.spec.elements.map((element) => (added.includes(element) ? { ...element, timing: { ...element.timing, duration: run.at - element.timing.startTime } } : element)) };
  return endHoldAt(ended, roughEnd, run.at);
}

// The drawing was held long enough for any run; once the run is known it ends with it, so the lesson is not padded with
// seconds of a still picture after the last step.
function endHoldAt(spec: VisualSpec, roughEnd: number, end: number): VisualSpec {
  if (end >= roughEnd) return spec;
  const lastUse = (id: string): number => Math.max(end, ...spec.motions.filter((motion) => motion.targets.includes(id)).map((motion) => motion.timing.startTime + motion.timing.duration));
  return {
    ...spec,
    elements: spec.elements.map((element) => {
      const { startTime, duration } = element.timing;
      if (Math.abs(startTime + duration - roughEnd) > 1e-6) return element;
      const owner = element.builder?.parent ?? element.id;
      return { ...element, timing: { startTime, duration: Math.max(lastUse(owner), lastUse(element.id)) - startTime } };
    }),
  };
}
