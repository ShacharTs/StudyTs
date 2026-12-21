import { neighbours, type StageGraph } from './stageGraph';

// The searches a walkthrough can run on a drawn graph. Each is one loop with a different frontier, as the builder before
// the redesign ran them: a queue (BFS), a stack (DFS), or a priority by distance (Dijkstra) or by edge weight (Prim).
export const GRAPH_SEARCHES = ['bfs', 'dfs', 'dijkstra', 'prim'] as const;
export type GraphSearch = (typeof GRAPH_SEARCHES)[number];

export type SearchEvent =
  | { type: 'start'; vertex: string }
  | { type: 'visit'; vertex: string; via: string | null; edge: string | null; order: string[]; frontier: string[]; distance: number }
  | { type: 'discover'; vertex: string; via: string; edge: string; frontier: string[]; distance: number };

interface Candidate {
  vertex: string;
  via: string | null;
  edge: string | null;
  priority: number;
  seq: number;
}

function takeNext(frontier: Candidate[], search: GraphSearch): Candidate {
  if (search === 'bfs') return frontier.shift() as Candidate;
  if (search === 'dfs') return frontier.pop() as Candidate;
  const best = frontier.reduce((chosen, item) => (item.priority < chosen.priority || (item.priority === chosen.priority && item.seq < chosen.seq) ? item : chosen));
  frontier.splice(frontier.indexOf(best), 1);
  return best;
}

// The frontier in the order it will be taken from, as labels, for the line under the drawing.
function snapshot(frontier: Candidate[], search: GraphSearch, labelOf: (id: string) => string): string[] {
  const ordered = [...frontier];
  if (search === 'dfs') ordered.reverse();
  if (search === 'dijkstra' || search === 'prim') ordered.sort((a, b) => a.priority - b.priority || a.seq - b.seq);
  return ordered.map((item) => (search === 'dijkstra' ? `${labelOf(item.vertex)}:${item.priority}` : labelOf(item.vertex)));
}

interface SearchState {
  graph: StageGraph;
  search: GraphSearch;
  frontier: Candidate[];
  found: Set<string>;
  visited: string[];
  best: Map<string, number>;
  events: SearchEvent[];
  seq: number;
  labelOf: (id: string) => string;
}

// BFS marks a vertex when it is found, so it is queued once. DFS pushes every neighbour not yet done (the newest copy
// wins). Dijkstra and Prim push a vertex again only when it got cheaper.
const isPriced = (search: GraphSearch): boolean => search === 'dijkstra' || search === 'prim';

// One neighbour of the vertex just taken: skip it, or put it on the frontier.
function consider(state: SearchState, from: string, next: { vertex: string; edge: string; weight: number }): void {
  if (state.visited.includes(next.vertex) || (state.search === 'bfs' && state.found.has(next.vertex))) return;
  const cost = state.search === 'prim' ? next.weight : (state.best.get(from) ?? 0) + next.weight;
  if (isPriced(state.search) && cost >= (state.best.get(next.vertex) ?? Infinity)) return;
  state.found.add(next.vertex);
  state.best.set(next.vertex, cost);
  state.frontier.push({ vertex: next.vertex, via: from, edge: next.edge, priority: cost, seq: state.seq++ });
  state.events.push({ type: 'discover', vertex: next.vertex, via: from, edge: next.edge, frontier: snapshot(state.frontier, state.search, state.labelOf), distance: cost });
}

// Runs one search from a start vertex and lists what it did, in order. Pure; a missing start gives an empty list.
export function runGraphSearch(graph: StageGraph, search: GraphSearch, start: string): SearchEvent[] {
  if (!graph.vertices.some((vertex) => vertex.id === start)) return [];
  const labelOf = (id: string) => graph.vertices.find((vertex) => vertex.id === id)?.label ?? id;
  const state: SearchState = { graph, search, frontier: [{ vertex: start, via: null, edge: null, priority: 0, seq: 0 }], found: new Set([start]), visited: [], best: new Map([[start, 0]]), events: [{ type: 'start', vertex: start }], seq: 1, labelOf };
  while (state.frontier.length > 0) {
    const item = takeNext(state.frontier, search);
    if (state.visited.includes(item.vertex)) continue;
    state.visited.push(item.vertex);
    state.events.push({ type: 'visit', vertex: item.vertex, via: item.via, edge: item.edge, order: state.visited.map(labelOf), frontier: snapshot(state.frontier, search, labelOf), distance: state.best.get(item.vertex) ?? 0 });
    const around = neighbours(graph, item.vertex);
    // A stack takes the last pushed first, so neighbours go on in reverse to be visited in reading order.
    for (const next of search === 'dfs' ? [...around].reverse() : around) consider(state, item.vertex, next);
  }
  return state.events;
}
