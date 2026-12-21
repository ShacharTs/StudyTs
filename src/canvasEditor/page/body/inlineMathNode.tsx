import '@engine/latex/katexEager';
import { createElement, useEffect, useRef, type FocusEvent, type FormEvent, type KeyboardEvent } from 'react';
import { Node, InputRule, type Editor, nodePasteRule, mergeAttributes } from '@tiptap/core';
import { NodeSelection, Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { NodeViewWrapper, ReactNodeViewRenderer, type ReactNodeViewProps } from '@tiptap/react';
import { renderLatex } from '@engine/latex';
import type { MathfieldElement } from 'mathlive';
import { useMathlive } from '../../objectViews/mathliveLoader';
import { inlineMathIgnoreMutation, inlineMathStopEvent } from './inlineMathEvents';
import { markBodyActive, setLastFormula, takeInlineFormulaFocus } from './pageBodyEditors';
import { useCanvasStore } from '@canvasStore';
import styles from './PageBody.module.css';

// A closing $ ends the math only when the text before it holds a non-empty $...$ pair on one line.
const INPUT_MATH = /\$([^$\n]+)\$$/;
const PASTE_MATH = /\$([^$\n]+)\$/g;

/**
 * The formula is always a live mathlive field, like a Word equation: empty slots show their
 * placeholder boxes, typing replaces them, and the field grows with its content. There is no
 * separate static view to switch to, so the text never jumps between two renderings.
 */
// Two spaces this close together count as a double space that leaves the formula.
const DOUBLE_SPACE_MS = 500;

function InlineMathView({ node, updateAttributes, editor, getPos, deleteNode }: ReactNodeViewProps) {
  const latex = String(node.attrs.latex ?? '');
  const fieldRef = useRef<MathfieldElement | null>(null);
  const { html, error } = renderLatex(latex, false);
  // Until mathlive has loaded, an editable formula shows its formatted math; the field replaces it once ready.
  const mathReady = useMathlive(editor.isEditable);

  // Seeds the field from the stored LaTeX once, silently, so the seed is not written back as an edit.
  useEffect(() => {
    const field = fieldRef.current;
    if (field && field.getValue('latex') !== latex) field.setValue(latex, { silenceNotifications: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the field owns its value after it appears
  }, [mathReady]);

  const onInput = (e: FormEvent<HTMLElement>) => {
    updateAttributes({ latex: (e.currentTarget as MathfieldElement).getValue('latex') });
  };

  // Two quick spaces leave the formula for the text after it, so the keyboard never needs the mouse.
  const lastSpaceAt = useRef(0);
  const leaveAfterNode = () => {
    const pos = getPos();
    if (typeof pos !== 'number') return;
    editor.chain().setTextSelection(pos + node.nodeSize).focus().run();
  };

  // An emptied formula keeps its node: its placeholders come back, as in Word. Escape hands focus back to the text.
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.currentTarget.blur();
      return;
    }
    // Backspace in an empty formula has nothing left to delete inside it, so it removes the formula instead of leaving the caret stuck.
    if (e.key === 'Backspace' && (e.currentTarget as MathfieldElement).getValue('latex').trim() === '') {
      e.preventDefault();
      // Removing the formula unmounts the field that holds focus, so focus goes back to the text at the same spot.
      const pos = getPos();
      deleteNode();
      if (typeof pos === 'number') {
        window.setTimeout(() => editor.chain().setTextSelection(pos).focus().run(), 0);
      }
      return;
    }
    if (e.key !== ' ') return;
    const now = Date.now();
    if (now - lastSpaceAt.current < DOUBLE_SPACE_MS) {
      e.preventDefault();
      lastSpaceAt.current = 0;
      leaveAfterNode();
      return;
    }
    lastSpaceAt.current = now;
  };

  // The text editor listens for presses natively on its root, before React sees them, so the stop has to be native too.
  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    // The text editor must not see presses on the field, or it moves the caret out. Mathlive places the caret
    // from the press itself, so the default is left alone: cancelling it would drop the click position.
    const keepPress = (e: Event) => e.stopPropagation();
    const kinds = ['pointerdown', 'mousedown', 'mouseup', 'click'] as const;
    kinds.forEach((kind) => field.addEventListener(kind, keepPress));
    // Remembered so a ribbon size change still finds this formula after focus moves to the ribbon.
    const remember = () => {
      setLastFormula(field.closest<HTMLElement>('[data-inline-math]'));
      markBodyActive(useCanvasStore.getState().currentPageId);
    };
    field.addEventListener('focusin', remember);
    // A formula just inserted takes focus here, so the first keys go into it.
    // Deferred: the text editor sets its own selection right after this mount, and that would take the focus back.
    if (takeInlineFormulaFocus()) {
      window.setTimeout(() => {
        field.focus();
        field.executeCommand?.('moveToMathfieldEnd');
      }, 0);
    }
    // A press on the formula's wrapper, outside the field's own box, must still open the field: the wrapper is not focusable, so the text editor kept focus.
    // Stopping the press here keeps ProseMirror from moving the caret out of the formula.
    const wrapper = field.closest<HTMLElement>('[data-inline-math]');
    const focusField = (e: Event) => {
      if (e.target instanceof Element && e.target.closest('math-field')) return;
      e.preventDefault();
      e.stopPropagation();
      field.focus();
    };
    wrapper?.addEventListener('mousedown', focusField);
    return () => {
      kinds.forEach((kind) => field.removeEventListener(kind, keepPress));
      field.removeEventListener('focusin', remember);
      wrapper?.removeEventListener('mousedown', focusField);
    };
  // Re-run when the page turns editable or mathlive arrives: the field only exists then.
  }, [editor.isEditable, mathReady]);

  // Read-only pages (print, preview) show the formatted math, not an editable field.
  if (!editor.isEditable || !mathReady) {
    return (
      <NodeViewWrapper as="span" data-inline-math="" className={styles.inlineMath} contentEditable={editor.isEditable ? false : undefined}>
        <span className={error ? styles.inlineError : undefined} dangerouslySetInnerHTML={{ __html: error ? latex : html }} />
      </NodeViewWrapper>
    );
  }

  return (
    // contentEditable=false makes the formula an island: the text editor stops pulling focus and keys back into the text.
    <NodeViewWrapper as="span" data-inline-math="" className={styles.inlineMath} contentEditable={false} style={{ fontSize: node.attrs.fontSize ?? undefined }}>
      {createElement('math-field', {
        ref: fieldRef,
        class: latex === '' ? `${styles.inlineField} ${styles.inlineEmpty}` : styles.inlineField,
        // Typing in the text is the editor: no on-screen keyboard pops up over the page.
        'virtual-keyboard-mode': 'off',
        onInput,
        onKeyDown,
        // Leaving an empty formula removes it, so no invisible leftover stays in the text.
        onBlur: (e: FocusEvent<HTMLElement>) => {
          const next = e.relatedTarget;
          if (next instanceof Node && e.currentTarget.contains(next)) return;
          if ((e.currentTarget as MathfieldElement).getValue('latex').trim() === '') deleteNode();
        },
      })}
    </NodeViewWrapper>
  );
}

/**
 * Inline math inside a page body. It is an atom, so the caret moves past it as one unit and the
 * math field's keys never reach the document (stopEvent below).
 */
type Side = 'end' | 'start';

// Puts the caret inside the formula's math field, at its end or start.
function focusFormulaAt(editor: Editor, pos: number, from: Side): boolean {
  const dom = editor.view.nodeDOM(pos);
  const field = dom instanceof HTMLElement ? dom.querySelector<HTMLElement & { executeCommand?: (cmd: string) => boolean }>('math-field') : null;
  if (!field) return false;
  field.focus();
  field.executeCommand?.(from === 'end' ? 'moveToMathfieldEnd' : 'moveToMathfieldStart');
  return true;
}

// The formula next to a collapsed caret, on the side Backspace (end) or Delete (start) reaches, with where it starts.
function adjacentFormula(editor: Editor, typeName: string, from: Side) {
  const { $from, empty } = editor.state.selection;
  if (!empty) return null;
  const neighbour = from === 'end' ? $from.nodeBefore : $from.nodeAfter;
  if (!neighbour || neighbour.type.name !== typeName) return null;
  return { node: neighbour, pos: from === 'end' ? $from.pos - neighbour.nodeSize : $from.pos };
}

// Backspace (from the end) or Delete (from the start) next to a formula enters its LaTeX; false when no formula is adjacent.
function enterFormulaAt(editor: Editor, typeName: string, from: Side): boolean {
  const selection = editor.state.selection;
  // A node selection of a formula (from an arrow key) must not be removed by Backspace or Delete: it enters the LaTeX.
  if (selection instanceof NodeSelection && selection.node.type.name === typeName) {
    return focusFormulaAt(editor, selection.from, from);
  }
  const found = adjacentFormula(editor, typeName, from);
  if (!found) return false;
  // An empty formula has nothing to edit: removing it here is the only way to clear it, since its field is invisible.
  if (String(found.node.attrs.latex ?? '').trim() === '') {
    return editor.commands.deleteRange({ from: found.pos, to: found.pos + found.node.nodeSize });
  }
  return focusFormulaAt(editor, found.pos, from);
}

export const InlineMath = Node.create({
  name: 'inlineMath',
  group: 'inline',
  inline: true,
  atom: true,
  // Not selectable as a block: a click edits the formula, so a selected formula cannot be deleted by a stray key press.
  selectable: false,

  addAttributes() {
    return {
      fontSize: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-font-size'),
        renderHTML: (attributes) => (attributes.fontSize ? { 'data-font-size': attributes.fontSize } : {}),
      },
      latex: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-latex') ?? '',
        renderHTML: (attributes) => ({ 'data-latex': attributes.latex }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-inline-math]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes({ 'data-inline-math': '' }, HTMLAttributes)];
  },

  renderText({ node }) {
    return `$${String(node.attrs.latex ?? '')}$`;
  },

  addNodeView() {
    return ReactNodeViewRenderer(InlineMathView, {
      stopEvent: inlineMathStopEvent,
      ignoreMutation: inlineMathIgnoreMutation,
    });
  },

  addInputRules() {
    return [
      new InputRule({
        find: INPUT_MATH,
        handler: ({ range, match, commands }) => {
          commands.insertContentAt(range, { type: this.name, attrs: { latex: match[1] } });
        },
      }),
    ];
  },

  addPasteRules() {
    return [
      nodePasteRule({
        find: PASTE_MATH,
        type: this.type,
        getAttributes: (match) => ({ latex: match[1] }),
      }),
    ];
  },

  // A formula inside a text selection gets the same highlight as the text around it. The atom has no DOM selection of its own.
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          decorations: (state) => {
            const { from, to, empty } = state.selection;
            if (empty) return null;
            const decos: Decoration[] = [];
            state.doc.nodesBetween(from, to, (node, pos) => {
              if (node.type.name === 'inlineMath') decos.push(Decoration.node(pos, pos + node.nodeSize, { class: styles.formulaSelected }));
            });
            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },

  addKeyboardShortcuts() {
    // Backspace or Delete beside a formula moves the caret into its LaTeX instead of removing the whole formula.
    const enterFormula = (from: 'end' | 'start'): boolean => enterFormulaAt(this.editor, this.name, from);
    return {
      Backspace: () => enterFormula('end'),
      Delete: () => enterFormula('start'),
    };
  },
});
