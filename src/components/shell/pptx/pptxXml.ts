// Small XML helpers and colour lookup shared by the PowerPoint reader.
import { strFromU8 } from 'fflate';

export type Files = Record<string, Uint8Array>;
export const EMU_PER_PX = 9525;

export function parseXml(files: Files, path: string): Document | null {
  const bytes = files[path];
  return bytes ? new DOMParser().parseFromString(strFromU8(bytes), 'application/xml') : null;
}

export function elementChildren(node: Element | null | undefined, tag: string): Element[] {
  return Array.from(node?.children ?? []).filter((child) => child.tagName === tag);
}

export function firstChild(node: Element | null | undefined, tag: string): Element | null {
  return elementChildren(node, tag)[0] ?? null;
}

export function descendant(node: Element | Document | null | undefined, tag: string): Element | null {
  return node?.getElementsByTagName(tag)[0] ?? null;
}

export const numAttr = (node: Element | null | undefined, name: string, fallback = 0): number => {
  const value = Number(node?.getAttribute(name));
  return node?.hasAttribute(name) && Number.isFinite(value) ? value : fallback;
};

function resolveTarget(dir: string, target: string): string {
  const resolved: string[] = [];
  for (const part of (target.startsWith('/') ? target.slice(1) : dir + target).split('/')) {
    if (part === '..') resolved.pop();
    else if (part !== '.') resolved.push(part);
  }
  return resolved.join('/');
}

// rId -> absolute path in the zip, from the .rels file next to `path`.
export function relationshipsOf(files: Files, path: string): Record<string, { target: string; type: string }> {
  const dir = path.slice(0, path.lastIndexOf('/') + 1);
  const rels = parseXml(files, `${dir}_rels/${path.slice(dir.length)}.rels`);
  const out: Record<string, { target: string; type: string }> = {};
  for (const rel of Array.from(rels?.getElementsByTagName('Relationship') ?? [])) {
    const id = rel.getAttribute('Id');
    const target = rel.getAttribute('Target');
    if (id && target) out[id] = { target: resolveTarget(dir, target), type: rel.getAttribute('Type') ?? '' };
  }
  return out;
}

export function relatedPath(files: Files, path: string, typeEnd: string): string | undefined {
  return Object.values(relationshipsOf(files, path)).find((rel) => rel.type.endsWith(typeEnd))?.target;
}

export interface Theme { colors: Record<string, string>; map: Record<string, string>; major: string; minor: string }

const DEFAULT_MAP: Record<string, string> = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };

const WHITE = 'FFFFFF';
const BLACK = '000000';

function schemeColors(doc: Document | null): Record<string, string> {
  const colors: Record<string, string> = { dk1: BLACK, lt1: WHITE };
  for (const entry of Array.from(descendant(doc, 'a:clrScheme')?.children ?? [])) {
    const inner = entry.children[0];
    const value = inner?.getAttribute('val') ?? inner?.getAttribute('lastClr');
    if (value) colors[entry.tagName.replace('a:', '')] = value;
  }
  return colors;
}

function colorMapOf(master: Document | null): Record<string, string> {
  const map = { ...DEFAULT_MAP };
  for (const attr of Array.from(descendant(master, 'p:clrMap')?.attributes ?? [])) map[attr.name] = attr.value;
  return map;
}

export function readTheme(files: Files, masterPath: string | undefined): Theme {
  const themePath = masterPath ? relatedPath(files, masterPath, '/theme') : undefined;
  const doc = themePath ? parseXml(files, themePath) : null;
  const font = (tag: string) => descendant(descendant(doc, tag), 'a:latin')?.getAttribute('typeface') ?? '';
  return {
    colors: schemeColors(doc),
    map: colorMapOf(masterPath ? parseXml(files, masterPath) : null),
    major: font('a:majorFont'),
    minor: font('a:minorFont'),
  };
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

// lumMod / lumOff are the two colour edits PowerPoint's own palette uses (lighter / darker theme shades).
function adjustLuminance(hex: string, mod: number, off: number): string {
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (d !== 0) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  const l2 = clamp01(l * mod + off);
  const c = (1 - Math.abs(2 * l2 - 1)) * s;
  const x = c * (1 - Math.abs(((h % 6) + 6) % 6 % 2 - 1));
  const m = l2 - c / 2;
  const sector = Math.floor(((h % 6) + 6) % 6);
  const [r1, g1, b1] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][sector];
  return [r1, g1, b1].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
}

// Reads a colour node's hex by its kind: a literal, a system colour, a preset (white or black), or a theme slot.
const HEX_READERS: Record<string, (node: Element, theme: Theme) => string | undefined> = {
  'a:srgbClr': (node) => node.getAttribute('val') ?? undefined,
  'a:sysClr': (node) => node.getAttribute('lastClr') ?? undefined,
  'a:prstClr': (node) => (node.getAttribute('val') === 'white' ? WHITE : BLACK),
  'a:schemeClr': (node, theme) => {
    const name = node.getAttribute('val') ?? '';
    return theme.colors[theme.map[name] ?? name];
  },
};

const hexOf = (node: Element, theme: Theme): string | undefined => HEX_READERS[node.tagName]?.(node, theme);

// The CSS colour of a fill element's colour child (srgbClr, schemeClr, sysClr, prstClr), or undefined.
export function colorOf(holder: Element | null | undefined, theme: Theme): string | undefined {
  const node = holder && Array.from(holder.children).find((child) => /Clr$/.test(child.tagName));
  const hex = node ? hexOf(node, theme) : undefined;
  if (!node || !hex || !/^[0-9a-f]{6}$/i.test(hex)) return undefined;
  const mod = numAttr(firstChild(node, 'a:lumMod'), 'val', 100000) / 100000;
  const off = numAttr(firstChild(node, 'a:lumOff'), 'val', 0) / 100000;
  const solid = mod === 1 && off === 0 ? hex : adjustLuminance(hex, mod, off);
  // a:alpha makes the colour see-through (a dim overlay card, faded text); without it such a fill would cover what is behind it.
  const alpha = numAttr(firstChild(node, 'a:alpha'), 'val', 100000) / 100000;
  if (alpha >= 1) return `#${solid}`;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(solid.slice(i, i + 2), 16));
  return `rgba(${r},${g},${b},${clamp01(alpha).toFixed(3)})`;
}

/** A solid or first-gradient-stop fill as CSS, 'none' for noFill, undefined when the element has no fill. */
export function fillOf(properties: Element | null | undefined, theme: Theme): string | undefined {
  if (!properties) return undefined;
  if (firstChild(properties, 'a:noFill')) return 'none';
  const solid = firstChild(properties, 'a:solidFill');
  if (solid) return colorOf(solid, theme);
  const stop = descendant(firstChild(properties, 'a:gradFill'), 'a:gs');
  return stop ? colorOf(stop, theme) : undefined;
}

/** Body text colour when nothing else says: the theme's tx1. */
export function defaultTextColor(theme: Theme): string {
  return `#${theme.colors[theme.map.tx1 ?? 'dk1'] ?? BLACK}`;
}

/** The slide background when neither the slide nor its layout and master set one. */
export const DEFAULT_BACKGROUND = `#${WHITE}`;
