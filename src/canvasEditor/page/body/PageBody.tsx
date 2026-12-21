import { stableStringify } from '@core/shared/stableJson';
import { useEffect, type MouseEvent } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Link from '@tiptap/extension-link';
import { useCanvasStore } from '@canvasStore';
import { isEmptyPageBody, type PageBody as PageBodyDoc } from '../../../core/canvasBlocks/pageBody';
import { InlineMath } from './inlineMathNode';
import { BODY_FORMAT_EXTENSIONS, BODY_TEXT_EXTENSIONS } from './bodyExtensions';
import { focusPageBody, markBodyActive, notifyBodyChanged, registerPageBodyEditor, releaseBodyActive, setLastFormula, unregisterPageBodyEditor } from './pageBodyEditors';
import styles from './PageBody.module.css';

const EMPTY_DOC: PageBodyDoc = { type: 'doc', content: [{ type: 'paragraph' }] };

interface PageBodyProps {
  pageId: string;
  margin: number;
  editable: boolean;
}

/**
 * The Word-style text of one page, laid out inside the page margins. The body is written to the
 * store without an undo step: TipTap keeps its own history, and the canvas undo stack must not
 * fill with one entry per keystroke.
 */
export function PageBody({ pageId, margin, editable }: PageBodyProps) {
  const body = useCanvasStore((s) => s.doc.pages.find((p) => p.id === pageId)?.body);

  const editor = useEditor(
    {
      // Link comes from the existing extension, so StarterKit must not register its own copy.
      extensions: [StarterKit.configure({ link: false }), Link.configure({ openOnClick: false }), InlineMath, ...BODY_TEXT_EXTENSIONS, ...BODY_FORMAT_EXTENSIONS],
      content: body ?? EMPTY_DOC,
      editable,
      onFocus: () => {
        setLastFormula(null);
        markBodyActive(pageId);
      },
      // Typing or moving in the text makes the text the target again, so the formula stops being the target.
      onSelectionUpdate: ({ editor: current }) => {
        if (current.isFocused) setLastFormula(null);
        notifyBodyChanged();
      },
      // Moving to the Home ribbon (its size box) keeps the page text as the target.
      onBlur: ({ event }) => {
        const next = event.relatedTarget;
        // Focus moving to the ribbon or into a formula of this page keeps the page text as the target.
        if (next instanceof Element && (next.closest('#ribbon-bar') || next.closest('[data-page-body]'))) return;
        releaseBodyActive(pageId);
      },
      immediatelyRender: false,
      editorProps: { attributes: { dir: 'auto', 'aria-label': 'Page text' } },
      onUpdate: ({ editor: current }) => {
        const json = current.getJSON() as PageBodyDoc;
        const nextBody = isEmptyPageBody(json) ? undefined : json;
        // The editor also reports an update when it mounts or re-parses the same text; that is no edit, so nothing is written.
        const stored = useCanvasStore.getState().doc.pages.find((p) => p.id === pageId)?.body;
        if (stableStringify(stored ?? null) === stableStringify(nextBody ?? null)) return;
        useCanvasStore.getState()._api.patchPageRaw(pageId, { body: nextBody });
      },
    },
    [pageId]
  );

  // Only the editable body registers: the Pages thumbnail and print copies mount later for the same page and would
  // otherwise replace it, so empty-paper clicks and ribbon commands would target a read-only copy.
  useEffect(() => {
    if (!editor || !editable) return;
    registerPageBodyEditor(pageId, editor);
    return () => unregisterPageBodyEditor(pageId, editor);
  }, [editor, pageId, editable]);

  // Pulls changes made outside the editor (AI, undo of another command). Comparing first keeps the
  // caret still while the user types, because the store then already holds what the editor shows.
  useEffect(() => {
    if (!editor) return;
    const current = editor.getJSON();
    const next = body ?? EMPTY_DOC;
    if (isEmptyPageBody(body) && isEmptyPageBody(current as PageBodyDoc)) return;
    if (JSON.stringify(current) === JSON.stringify(next)) return;
    editor.commands.setContent(next, { emitUpdate: false });
  }, [editor, body]);

  useEffect(() => {
    editor?.setEditable(editable);
  }, [editor, editable]);

  // The box covers the empty paper below the text, which is not part of the editor's own DOM. A press there
  // lands the caret at the end of the text instead of doing nothing; presses on the text stay with ProseMirror.
  const onBoxMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (e.target instanceof Node && editor?.view.dom.contains(e.target)) return;
    // Cancelling the default keeps the browser from moving focus to the non-focusable box before the caret lands.
    if (focusPageBody(pageId)) e.preventDefault();
  };

  return (
    <div className={styles.body} data-page-body style={{ inset: `${margin}mm` }} onMouseDown={onBoxMouseDown}>
      <EditorContent editor={editor} />
    </div>
  );
}
