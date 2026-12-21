import type { ClipVisualElementSpec as VisualElementSpec, ClipVisualSpec as VisualSpec } from '../../types/visualSpec';

// The graph a drawing shows: every shape an arrow or line joins is a vertex, every connector an edge. A walkthrough runs
// on this, so any graph drawn in the Studio (a template or a hand-made one) can be animated automatically.
export interface StageVertex {
  id: string;
  label: string;
}

export interface StageEdge {
  id: string;
  from: string;
  to: string;
  directed: boolean;
  /** The edge's own label (a weight, or the symbols an automaton reads on it). */
  label: string;
  /** The label as a number, 1 when it has none. */
  weight: number;
}

export interface StageGraph {
  vertices: StageVertex[];
  edges: StageEdge[];
}

// The words on an object: its own content, else the first label part it owns (a node's name, an edge's weight).
export function wordsOf(spec: VisualSpec, element: VisualElementSpec): string {
  if (typeof element.content === 'string' && element.content.trim() !== '') return element.content.trim();
  const label = spec.elements.find((part) => part.builder?.parent === element.id && !part.builder.overlay && typeof part.content === 'string' && !/-label-(start|end)$/.test(part.id));
  return (label?.content ?? '').trim();
}

// Plain text of a label that may be written as a formula ($q_0$ reads as q0).
const plain = (text: string): string => text.replace(/\$/g, '').replace(/[_{}\\]/g, '').trim();

export function stageGraph(spec: VisualSpec): StageGraph {
  const byId = new Map(spec.elements.map((element) => [element.id, element]));
  const edges = spec.elements.flatMap((element): StageEdge[] => {
    const link = element.builder?.link;
    if (!link || !byId.has(link.from) || !byId.has(link.to)) return [];
    const label = plain(wordsOf(spec, element));
    const weight = Number(label);
    return [{ id: element.id, from: link.from, to: link.to, directed: link.arrow, label, weight: label !== '' && Number.isFinite(weight) ? weight : 1 }];
  });
  const ids = [...new Set(edges.flatMap((edge) => [edge.from, edge.to]))];
  // Vertices keep the stage order, so a walkthrough meets neighbours in the order they were drawn.
  const ordered = spec.elements.filter((element) => ids.includes(element.id)).map((element) => element.id);
  const vertices = ordered.map((id) => {
    const element = byId.get(id) as VisualElementSpec;
    return { id, label: plain(wordsOf(spec, element)) || element.builder?.name || id };
  });
  return { vertices, edges };
}

// The neighbours of a vertex, by label, so a search visits them in reading order (A before B). An undirected edge is
// walked both ways.
export function neighbours(graph: StageGraph, vertex: string): Array<{ vertex: string; edge: string; weight: number }> {
  const labelOf = (id: string) => graph.vertices.find((candidate) => candidate.id === id)?.label ?? id;
  return graph.edges
    .flatMap((edge) => {
      if (edge.from === vertex) return [{ vertex: edge.to, edge: edge.id, weight: edge.weight }];
      return !edge.directed && edge.to === vertex ? [{ vertex: edge.from, edge: edge.id, weight: edge.weight }] : [];
    })
    .sort((a, b) => labelOf(a.vertex).localeCompare(labelOf(b.vertex), undefined, { numeric: true }));
}
