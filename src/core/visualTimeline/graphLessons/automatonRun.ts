import type { StageGraph } from './stageGraph';

// One read of an automaton run: the state it was in, the symbol, the arrow it took and where it went. A symbol with no
// arrow stops the run (the word is rejected there).
export interface AutomatonMove {
  from: string;
  symbol: string;
  edge: string | null;
  to: string | null;
}

export interface AutomatonRun {
  moves: AutomatonMove[];
  accepted: boolean;
  /** The state the run ended in, or null when it got stuck. */
  end: string | null;
}

// The symbols an arrow reads: its label split on commas or spaces ("0,1" reads 0 and 1). ε is not read.
const symbolsOf = (label: string): string[] => label.split(/[,\s|]+/).map((symbol) => symbol.trim()).filter((symbol) => symbol !== '' && symbol !== 'ε');

// One step: the first arrow from `from` that reads `symbol`, or a dead end (no edge, no next state).
function moveOn(graph: StageGraph, from: string, symbol: string): AutomatonMove {
  const edge = graph.edges.find((candidate) => candidate.from === from && symbolsOf(candidate.label).includes(symbol));
  return { from, symbol, edge: edge?.id ?? null, to: edge?.to ?? null };
}

// Runs a word through the automaton drawn on the stage, one symbol at a time, from a start state. The run is
// deterministic: on several arrows for one symbol it takes the first one drawn.
export function runAutomaton(graph: StageGraph, start: string, word: string, accepting: readonly string[]): AutomatonRun {
  const moves: AutomatonMove[] = [];
  let state: string | null = start;
  for (const symbol of [...word]) {
    if (state === null) break;
    const move = moveOn(graph, state, symbol);
    moves.push(move);
    state = move.to;
  }
  return { moves, accepted: state !== null && accepting.includes(state), end: state };
}
