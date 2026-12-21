// Reads a shape's text: paragraphs, runs, sizes and colours, falling back through the layout and master styles.
import type { Paragraph, TextBody, TextRun } from './pptxTypes';
import { elementChildren, colorOf, descendant, firstChild, numAttr, type Theme } from './pptxXml';

const EMU_PER_PX = 9525;
const PT_TO_PX = 96 / 72;

export interface TextContext {
  theme: Theme;
  /** lstStyle / txStyles elements, most specific first. */
  styles: Element[];
  /** Placeholder body text gets bullets unless a paragraph says otherwise. */
  bullets: boolean;
  /** What a run with no colour of its own uses. */
  color?: string;
}

function levelNode(source: Element, level: number): Element | null {
  return firstChild(source, `a:lvl${level + 1}pPr`);
}

// First value found for `read` across the style sources, most specific first.
function inherited<T>(ctx: TextContext, level: number, read: (levelProps: Element) => T | undefined): T | undefined {
  for (const source of ctx.styles) {
    const lvl = levelNode(source, level);
    const found = lvl ? read(lvl) : undefined;
    if (found !== undefined) return found;
  }
  return undefined;
}

const sizeOf = (props: Element | null | undefined): number | undefined => {
  const raw = props?.getAttribute('sz');
  return raw ? (Number(raw) / 100) * PT_TO_PX : undefined;
};

// A bold / italic flag: the run's own value, then the paragraph default, then the inherited level default.
function flagOf(name: string, rPr: Element | null, paragraphDef: Element | null, inheritedFlag: () => unknown): boolean | undefined {
  const own = rPr?.getAttribute(name) ?? paragraphDef?.getAttribute(name);
  return own === null || own === undefined ? (inheritedFlag() as boolean | undefined) : own === '1';
}

const underlined = (rPr: Element | null): true | undefined => ((rPr?.getAttribute('u') ?? 'none') !== 'none' || undefined);

function runStyle(rPr: Element | null, paragraphDef: Element | null, level: number, ctx: TextContext): Omit<TextRun, 'text'> {
  const def = (read: (d: Element) => unknown) => inherited(ctx, level, (lvl) => {
    const d = firstChild(lvl, 'a:defRPr');
    return d ? read(d) : undefined;
  });
  const defFlag = (name: string) => () => def((d) => (d.hasAttribute(name) ? d.getAttribute(name) === '1' : undefined));
  const solid = (el: Element | null) => colorOf(firstChild(el, 'a:solidFill'), ctx.theme);
  return {
    size: sizeOf(rPr) ?? sizeOf(paragraphDef) ?? (def(sizeOf) as number | undefined),
    bold: flagOf('b', rPr, paragraphDef, defFlag('b')),
    italic: flagOf('i', rPr, paragraphDef, defFlag('i')),
    underline: underlined(rPr),
    color: solid(rPr) ?? solid(paragraphDef) ?? (def((d) => solid(d)) as string | undefined) ?? ctx.color,
    font: firstChild(rPr, 'a:latin')?.getAttribute('typeface') ?? undefined,
  };
}

function runsOf(p: Element, level: number, ctx: TextContext): TextRun[] {
  const paragraphDef = firstChild(firstChild(p, 'a:pPr'), 'a:defRPr');
  const runs: TextRun[] = [];
  for (const node of Array.from(p.children)) {
    const style = () => runStyle(firstChild(node, 'a:rPr'), paragraphDef, level, ctx);
    if (node.tagName === 'a:br') runs.push({ text: '\n' });
    else if (node.tagName === 'a:r' || node.tagName === 'a:fld') runs.push({ text: descendant(node, 'a:t')?.textContent ?? '', ...style() });
  }
  return runs;
}

function bulletOf(pPr: Element | null, level: number, ctx: TextContext): string | undefined {
  if (firstChild(pPr, 'a:buNone')) return undefined;
  const own = firstChild(pPr, 'a:buChar')?.getAttribute('char');
  if (own) return own;
  if (firstChild(pPr, 'a:buAutoNum')) return '•';
  const inheritedBullet = inherited(ctx, level, (lvl) => (firstChild(lvl, 'a:buNone') ? '' : firstChild(lvl, 'a:buChar')?.getAttribute('char') ?? undefined));
  if (inheritedBullet !== undefined) return inheritedBullet || undefined;
  return ctx.bullets ? '•' : undefined;
}

function marginOf(pPr: Element | null, name: string, level: number, ctx: TextContext): number {
  if (pPr?.hasAttribute(name)) return numAttr(pPr, name) / EMU_PER_PX;
  return (inherited(ctx, level, (lvl) => (lvl.hasAttribute(name) ? numAttr(lvl, name) : undefined)) ?? 0) / EMU_PER_PX;
}

function paragraphSize(p: Element, runs: TextRun[], scale: number): number {
  const endProps = firstChild(p, 'a:endParaRPr');
  return runs.find((run) => run.size)?.size ?? (endProps && sizeOf(endProps)) ?? 18 * PT_TO_PX * scale;
}

function paragraphOf(p: Element, ctx: TextContext, scale: number): Paragraph {
  const pPr = firstChild(p, 'a:pPr');
  const level = numAttr(pPr, 'lvl', 0);
  const runs = runsOf(p, level, ctx).map((run) => ({ ...run, size: run.size === undefined ? undefined : run.size * scale }));
  const bullet = bulletOf(pPr, level, ctx);
  const align = pPr?.getAttribute('algn') ?? inherited(ctx, level, (lvl) => lvl.getAttribute('algn') ?? undefined);
  const left = marginOf(pPr, 'marL', level, ctx);
  return {
    runs,
    align,
    bullet,
    marginLeft: left + (bullet && left === 0 ? 24 * (level + 1) : 0),
    indent: marginOf(pPr, 'indent', level, ctx) || (bullet ? -18 : 0),
    size: paragraphSize(p, runs, scale),
  };
}

const ANCHORS = { t: 'top', ctr: 'middle', b: 'bottom' } as const;

const ownsLayout = (bodyPr: Element | null): boolean => !!bodyPr && (bodyPr.hasAttribute('anchor') || bodyPr.hasAttribute('lIns'));

export function readTextBody(txBody: Element | null, ctx: TextContext, bodyPrFallback?: Element | null): TextBody | undefined {
  if (!txBody) return undefined;
  const bodyPr = firstChild(txBody, 'a:bodyPr');
  const props = ownsLayout(bodyPr) ? bodyPr : (bodyPrFallback ?? bodyPr);
  const scale = numAttr(descendant(bodyPr, 'a:normAutofit'), 'fontScale', 100000) / 100000;
  const paragraphs = elementChildren(txBody, 'a:p').map((p) => paragraphOf(p, ctx, scale));
  if (paragraphs.every((p) => p.runs.every((run) => run.text === ''))) return undefined;
  const inset = (name: string, fallback: number) => numAttr(props, name, fallback) / EMU_PER_PX;
  return {
    paragraphs,
    anchor: ANCHORS[(props?.getAttribute('anchor') ?? 't') as keyof typeof ANCHORS] ?? 'top',
    inset: [inset('lIns', 91440), inset('tIns', 45720), inset('rIns', 91440), inset('bIns', 45720)],
    scale,
  };
}

