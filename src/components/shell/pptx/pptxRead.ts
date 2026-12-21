// Reads a .pptx into slides the viewer can draw. Layout, fonts and pictures follow the file; effects, charts and
// animations are not reproduced, and the original file stays one click away as a download.
import { unzipSync } from 'fflate';
import type { Slide } from './pptxTypes';
import { treeItems, type Scope } from './pptxShapes';
import { colorOf, DEFAULT_BACKGROUND, descendant, EMU_PER_PX, fillOf, firstChild, numAttr, parseXml, readTheme, relatedPath, relationshipsOf, type Files, type Theme } from './pptxXml';

const DEFAULT_SIZE = { width: 1280, height: 720 };

function backgroundOf(docs: (Document | null)[], theme: Theme): string {
  for (const doc of docs) {
    const bgPr = firstChild(firstChild(descendant(doc, 'p:cSld'), 'p:bg'), 'p:bgPr');
    const ref = firstChild(firstChild(descendant(doc, 'p:cSld'), 'p:bg'), 'p:bgRef');
    const color = fillOf(bgPr, theme) ?? colorOf(ref, theme);
    if (color && color !== 'none') return color;
  }
  return DEFAULT_BACKGROUND;
}

function slidePaths(files: Files): string[] {
  const presentation = parseXml(files, 'ppt/presentation.xml');
  const rels = relationshipsOf(files, 'ppt/presentation.xml');
  return Array.from(presentation?.getElementsByTagName('p:sldId') ?? []).flatMap((id) => {
    const path = rels[id.getAttribute('r:id') ?? '']?.target;
    return path ? [path] : [];
  });
}

function slideSize(files: Files): { width: number; height: number } {
  const size = descendant(parseXml(files, 'ppt/presentation.xml'), 'p:sldSz');
  return size ? { width: numAttr(size, 'cx') / EMU_PER_PX, height: numAttr(size, 'cy') / EMU_PER_PX } : DEFAULT_SIZE;
}

/** Slides in presentation order. `urls` collects the picture object URLs so the caller can revoke them. */
export function readPptx(bytes: Uint8Array, urls: string[]): Slide[] {
  const files = unzipSync(bytes);
  const { width, height } = slideSize(files);
  return slidePaths(files).map((path, index) => {
    const layoutPath = relatedPath(files, path, '/slideLayout');
    const masterPath = layoutPath ? relatedPath(files, layoutPath, '/slideMaster') : undefined;
    const theme = readTheme(files, masterPath);
    const slideDoc = parseXml(files, path);
    const layoutDoc = layoutPath ? parseXml(files, layoutPath) : null;
    const masterDoc = masterPath ? parseXml(files, masterPath) : null;
    const tree = (doc: Document | null) => descendant(descendant(doc, 'p:cSld'), 'p:spTree');
    const scope: Scope = {
      files, slidePath: path, theme, urls,
      layoutTree: tree(layoutDoc), masterTree: tree(masterDoc), masterStyles: descendant(masterDoc, 'p:txStyles'),
    };
    const decor = (docPath: string | undefined): Scope => ({ ...scope, slidePath: docPath ?? path, decor: true });
    const items = [
      ...treeItems(scope.masterTree, decor(masterPath)),
      ...treeItems(scope.layoutTree, decor(layoutPath)),
      ...treeItems(tree(slideDoc), scope),
    ];
    return { number: index + 1, width, height, background: backgroundOf([slideDoc, layoutDoc, masterDoc], theme), items };
  });
}
