/**
 * Helpers for a page's optional TipTap body. Pure and free of editor imports: the server
 * imports the scene converter, so this module must not pull in the editor runtime.
 */
import type { JSONContent } from '@tiptap/core';

export type PageBody = JSONContent;

function hasContent(node: JSONContent): boolean {
  if (node.type === 'text') return (node.text ?? '').length > 0;
  if (node.type === 'inlineMath') return true;
  return (node.content ?? []).some(hasContent);
}

/** An empty body is stored as no body at all, so an untouched page writes the same file as before. */
export function isEmptyPageBody(body: PageBody | undefined): boolean {
  return !body || !hasContent(body);
}

export function isPageBodyShape(value: unknown): value is PageBody {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && (value as { type?: unknown }).type === 'doc';
}

function blockText(node: JSONContent): string {
  if (node.type === 'text') return node.text ?? '';
  // Math is written as the typed $...$ so AI and search readers see the notation the author used.
  if (node.type === 'inlineMath') return `$${String(node.attrs?.latex ?? '')}$`;
  return (node.content ?? []).map(blockText).join('');
}

/** One line per top-level block: the copy the AI and MCP readers get next to the rich body. */
export function pageBodyPlainText(body: PageBody | undefined): string {
  if (!body) return '';
  return (body.content ?? []).map(blockText).join('\n');
}
