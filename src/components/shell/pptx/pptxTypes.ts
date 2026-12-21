// The parts of a PowerPoint slide the in-app viewer can draw. Sizes are CSS pixels at the slide's own size (EMU / 9525).
export interface TextRun { text: string; size?: number; bold?: boolean; italic?: boolean; underline?: boolean; color?: string; font?: string }
export interface Paragraph { runs: TextRun[]; align?: string; bullet?: string; marginLeft: number; indent: number; size: number }
export interface TextBody { paragraphs: Paragraph[]; anchor: 'top' | 'middle' | 'bottom'; inset: [number, number, number, number]; scale: number }
export interface Box { x: number; y: number; w: number; h: number; rotate: number; flipH: boolean; flipV: boolean }
export interface TableCell { text: TextBody; fill?: string; span: number }

export type SlideItem =
  | { kind: 'shape'; box: Box; geometry: string; fill?: string; line?: { color: string; width: number }; text?: TextBody; font?: string }
  | { kind: 'image'; box: Box; url: string }
  | { kind: 'line'; box: Box; color: string; width: number }
  | { kind: 'table'; box: Box; columns: number[]; rows: { height: number; cells: TableCell[] }[]; font?: string };

export interface Slide { number: number; width: number; height: number; background: string; items: SlideItem[] }
