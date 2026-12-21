import { useState, useRef, useLayoutEffect, useEffect } from 'react';
import { BlurCommitInput } from '@components/shared/BlurCommitInput';
import { useCanvasStore, setProp, pxToMm, type SceneObject } from '@canvasStore';
import { patchLayout } from '@canvasEditor/saving/sceneSaving';
import { detectDirectionFromText } from '@i18n/localizedValue';
import { LatexText } from './LatexText';
import { computeGrownSize } from './textFit';
import { isAutoFit, layoutZoomOf, measureTextBox, fittedBox, widthCapMm, contentCapPx, pageWidthOf } from './autoFit';
import { takeTextEditRequest } from './textEditRequest';
import { useIsPagePreview } from '@canvasEditor/page/pagePreviewContext';
import styles from './ObjectViews.module.css';

const TEXT_BOX_PADDING_MM = 1;

const stickyOrPlainInk = (sticky: boolean): string => (sticky ? 'var(--sticky-ink)' : 'var(--text-1)');
const fillOf = (fill: unknown): string | undefined => (typeof fill === 'string' && fill !== 'transparent' ? fill : undefined);

function readTextProps(p: SceneObject['props'], stickyStyle: string) {
  const sticky = p.variant === 'sticky';
  return {
    text: (p.text as string) ?? (p.label as string) ?? '',
    fontSize: (p.fontSize as number) ?? 12,
    color: (p.color as string) ?? stickyOrPlainInk(sticky),
    align: (p.align as React.CSSProperties['textAlign']) ?? 'left',
    fill: fillOf(p.fill),
    stickyClass: sticky ? stickyStyle : '',
  };
}

// Auto-fit: the box follows the rendered text both ways (wider up to its cap, shorter or taller to the words). Layout only.
function fitToText(obj: SceneObject, el: HTMLElement | null): void {
  if (!el) return;
  const zoom = layoutZoomOf(el, obj);
  const capMm = widthCapMm(obj, pageWidthOf(obj.id));
  const measure = measureTextBox(el, contentCapPx(capMm) * zoom);
  const normalized = measure && { widthPx: measure.widthPx / zoom, heightPx: measure.heightPx / zoom };
  const box = normalized && fittedBox(obj, normalized, capMm);
  if (!box) return;
  const props = obj.props.maxWidth === capMm ? obj.props : { ...obj.props, maxWidth: capMm };
  patchLayout(obj.id, { ...box, props });
}

// Auto-fit off (or while typing): the box only grows once the text stops fitting its height.
function growToContent(obj: SceneObject, el: HTMLElement | null, editing: boolean): void {
  if (!el) return;
  const zoom = layoutZoomOf(el, obj);
  const prevHeight = el.style.height;
  if (editing) el.style.height = 'auto';
  // Normalize by any layout-level zoom so measurements stay in un-zoomed millimetres regardless of scaling mode.
  const contentW = pxToMm(el.scrollWidth, zoom);
  const contentH = pxToMm(el.scrollHeight, zoom);
  if (editing) el.style.height = prevHeight;
  const grown = computeGrownSize(obj.w, obj.h, contentW, contentH, TEXT_BOX_PADDING_MM);
  if (grown) patchLayout(obj.id, { w: grown.w, h: grown.h });
}

export function TextView({ obj }: { obj: SceneObject }) {
  const isPreviewAtStart = useIsPagePreview();
  const [editing, setEditing] = useState(() => !isPreviewAtStart && takeTextEditRequest(obj.id));
  const [draft, setDraft] = useState('');
  const contentRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const { text, fontSize, color, align, fill, stickyClass } = readTextProps(obj.props, styles.sticky);
  const dir = detectDirectionFromText(editing ? draft : text);
  const isPreview = useIsPagePreview();

  const [fontsLoaded, setFontsLoaded] = useState(0);
  useEffect(() => {
    // Text re-wraps once a web font arrives, so the fit is measured again then.
    void document.fonts?.ready.then(() => setFontsLoaded((n) => n + 1));
  }, []);

  // The fit writes w/h, which hands back a new `obj`; keying on the object would refit on every own write.
  // Keyed on the id and the content inputs instead, with the current box read fresh from the store.
  const autoFit = isAutoFit(obj.props);
  const { maxWidth } = obj.props;
  const objId = obj.id;
  useLayoutEffect(() => {
    if (isPreview) return;
    const current = useCanvasStore.getState().doc.objects[objId];
    if (!current) return;
    if (autoFit && !editing) fitToText(current, contentRef.current);
    else growToContent(current, editing ? textareaRef.current : contentRef.current, editing);
  }, [objId, text, draft, fontSize, autoFit, maxWidth, fontsLoaded, editing, isPreview]);

  const startEditing = () => {
    setDraft(text);
    setEditing(true);
  };

  if (!editing && !text) {
    return (
      <div
        onDoubleClick={startEditing}
        className={`${styles.textEmpty} ${stickyClass}`}
      >
        Double-click to edit text ($math$)
      </div>
    );
  }

  return (
    <div
      className={`${styles.textRoot} ${stickyClass}`}
      style={{ '--ta': align, '--fs': `${fontSize}pt`, '--c': color, ...(fill && { background: fill }) } as React.CSSProperties}
    >
      {editing ? (
        <BlurCommitInput
          multiline
          inputRef={textareaRef}
          autoFocus
          dir={dir}
          value={text}
          className={`${styles.textBody} ${styles.textArea}`}
          onChange={setDraft}
          onCommit={(value) => setProp(obj.id, 'text', value, 'Edit text')}
          onFinish={() => setEditing(false)}
          onCancel={() => setEditing(false)}
        />
      ) : (
        <div
          ref={contentRef}
          onDoubleClick={startEditing}
          dir={dir}
          className={`${styles.textBody} ${styles.textContent} ${styles.editableText}`}
        >
          <LatexText text={text} />
        </div>
      )}
    </div>
  );
}
