import path from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { SaxesParser, type SaxesTagNS } from 'saxes';

const PRESENTATION = 'ppt/presentation.xml';
const RELATIONSHIPS = 'ppt/_rels/presentation.xml.rels';
const PRESENTATION_NS = 'schemas.openxmlformats.org/presentationml/2006/main';
const DRAWING_NS = 'schemas.openxmlformats.org/drawingml/2006/main';
const REL_NS = 'schemas.openxmlformats.org/officeDocument/2006/relationships';
const MAX_XML_BYTES = 16 * 1024 * 1024;
const MAX_SLIDES = 500;
const MAX_TEXT = 120_000;

function parseXml(bytes: Uint8Array | undefined, onTag: (tag: SaxesTagNS) => void, onText?: (text: string) => void) {
  if (!bytes) throw new Error('A required PowerPoint XML part is missing');
  const parser = new SaxesParser({ xmlns: true });
  parser.on('doctype', () => { throw new Error('PowerPoint XML cannot contain a document type'); });
  parser.on('opentag', onTag);
  if (onText) parser.on('text', onText);
  return parser;
}

function slidePaths(parts: Record<string, Uint8Array>): string[] {
  const ids: string[] = [];
  const targets = new Map<string, string>();
  const presentation = parseXml(parts[PRESENTATION], (tag) => {
    if (tag.local !== 'sldId' || !tag.uri.endsWith(PRESENTATION_NS)) return;
    const id = Object.values(tag.attributes).find((attribute) => attribute.local === 'id' && attribute.uri.endsWith(REL_NS))?.value;
    if (!id) throw new Error('A slide relationship ID is missing');
    ids.push(id);
  });
  presentation.write(strFromU8(parts[PRESENTATION])).close();
  const relationships = parseXml(parts[RELATIONSHIPS], (tag) => {
    const { Id, TargetMode, Target, Type } = tag.attributes;
    if (tag.local !== 'Relationship' || !Type?.value.endsWith('/slide') || TargetMode?.value === 'External' || !Id || !Target) return;
    const target = path.posix.normalize(Target.value.startsWith('/') ? Target.value.slice(1) : `ppt/${Target.value}`);
    if (!/^ppt\/slides\/[^/]+\.xml$/.test(target) || targets.has(Id.value)) throw new Error('Invalid PowerPoint slide relationship');
    targets.set(Id.value, target);
  });
  relationships.write(strFromU8(parts[RELATIONSHIPS])).close();
  if (!ids.length || ids.length > MAX_SLIDES || new Set(ids).size !== ids.length) throw new Error('Invalid number or order of PowerPoint slides');
  return ids.map((id) => {
    const target = targets.get(id);
    if (!target) throw new Error(`PowerPoint slide relationship "${id}" could not be resolved`);
    return target;
  });
}

function slideText(bytes: Uint8Array | undefined): string {
  const paragraphs: string[] = [];
  let current = '';
  let inText = false;
  let isSlide = false;
  const parser = parseXml(bytes, (tag) => {
    if (tag.local === 'sld' && tag.uri.endsWith(PRESENTATION_NS)) isSlide = true;
    if (tag.local === 't' && tag.uri.endsWith(DRAWING_NS)) inText = true;
  }, (text) => { if (inText) current += text; });
  parser.on('closetag', (tag) => {
    if (!tag.uri.endsWith(DRAWING_NS)) return;
    if (tag.local === 't') inText = false;
    if (tag.local === 'p') {
      if (current.trim()) paragraphs.push(current.trim());
      current = '';
    }
  });
  parser.write(strFromU8(bytes!)).close();
  if (!isSlide) throw new Error('A PowerPoint slide part is invalid');
  return paragraphs.join('\n');
}

/** Reads the presentation's slide text in declared order. Missing parts and decks with no text fail closed. */
export function extractPptxText(bytes: Uint8Array): string {
  let xmlBytes = 0;
  const parts = unzipSync(bytes, {
    filter: ({ name, originalSize }) => {
      if (name !== PRESENTATION && name !== RELATIONSHIPS && !/^ppt\/slides\/[^/]+\.xml$/.test(name)) return false;
      xmlBytes += originalSize;
      if (xmlBytes > MAX_XML_BYTES) throw new Error('PowerPoint slide XML exceeds the extraction limit');
      return true;
    },
  });
  const slides = slidePaths(parts).map((name) => slideText(parts[name]));
  if (!slides.some(Boolean)) throw new Error('No extractable slide text was found');
  const text = slides.map((slide, index) => `## Slide ${index + 1}\n${slide || '[No extractable text on this slide]'}`).join('\n\n');
  if (text.length > MAX_TEXT) throw new Error('PowerPoint slide text exceeds the extraction limit');
  return text;
}
