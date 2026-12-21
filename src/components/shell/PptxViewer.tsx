/** Reads a PowerPoint attachment inside the page: one slide at a time, drawn from the file, with buttons, arrow keys and a thumbnail strip. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { readPptx } from './pptx/pptxRead';
import { SlideView } from './pptx/SlideView';
import type { Slide } from './pptx/pptxTypes';
import styles from './PptxViewer.module.css';

type State = { status: 'loading' } | { status: 'failed' } | { status: 'ready'; slides: Slide[] };

export interface PptxViewerProps {
  src: string;
  title: string;
  loadingText: string;
  failedText: string;
  previousLabel: string;
  nextLabel: string;
  /** "Slide {n} of {total}". */
  countLabel: string;
}

// Scales a slide of its own pixel size to fit inside a container's width and height, following the container as it resizes.
function useFitScale(width: number, height: number): [React.RefObject<HTMLDivElement>, number] {
  const ref = useRef<HTMLDivElement>(null) as React.RefObject<HTMLDivElement>;
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const update = () => {
      const next = Math.min(el.clientWidth / width, el.clientHeight / height);
      setScale(Number.isFinite(next) && next > 0 ? next : 1);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [width, height]);
  return [ref, scale];
}

function Stage({ slide }: { slide: Slide }) {
  const [ref, scale] = useFitScale(slide.width, slide.height);
  return (
    <div ref={ref} className={styles.stage} style={{ aspectRatio: `${slide.width} / ${slide.height}` }}>
      <div style={{ width: slide.width * scale, height: slide.height * scale, flexShrink: 0 }}>
        <div className={styles.scaled} style={{ transform: `scale(${scale})`, width: slide.width, height: slide.height }}>
          <SlideView slide={slide} />
        </div>
      </div>
    </div>
  );
}

function Thumb({ slide, active, onPick }: { slide: Slide; active: boolean; onPick: () => void }) {
  const scale = 140 / slide.width;
  return (
    <button type="button" className={`${styles.thumb} ${active ? styles.thumbActive : ''}`} onClick={onPick} aria-label={String(slide.number)} aria-current={active || undefined}>
      <span className={styles.thumbBox} style={{ width: 140, height: slide.height * scale }}>
        <span className={styles.scaled} style={{ transform: `scale(${scale})`, width: slide.width, height: slide.height }}><SlideView slide={slide} /></span>
      </span>
      <span className={styles.thumbNumber}>{slide.number}</span>
    </button>
  );
}

function useSlides(src: string): State {
  const [state, setState] = useState<State>({ status: 'loading' });
  useEffect(() => {
    const urls: string[] = [];
    let alive = true;
    fetch(src)
      .then((res) => (res.ok ? res.arrayBuffer() : Promise.reject(new Error(String(res.status)))))
      .then((buffer) => {
        if (alive) setState({ status: 'ready', slides: readPptx(new Uint8Array(buffer), urls) });
      })
      .catch(() => alive && setState({ status: 'failed' }));
    return () => {
      alive = false;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [src]);
  return state;
}

function Deck({ slides, props }: { slides: Slide[]; props: PptxViewerProps }) {
  const [index, setIndex] = useState(0);
  const go = useCallback((to: number) => setIndex(Math.min(slides.length - 1, Math.max(0, to))), [slides.length]);
  const onKeyDown = (event: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    go(index + step);
  };
  const slide = slides[index];
  if (!slide) return <p className={styles.note}>{props.failedText}</p>;
  return (
    <div className={styles.deck} tabIndex={0} onKeyDown={onKeyDown} aria-label={props.title}>
      <Stage key={slide.number} slide={slide} />
      <div className={styles.bar}>
        <button type="button" className={styles.nav} onClick={() => go(index - 1)} disabled={index === 0} aria-label={props.previousLabel} title={props.previousLabel}><ChevronLeft size={18} aria-hidden="true" /></button>
        <span className={styles.count} aria-live="polite">{props.countLabel.replace('{n}', String(index + 1)).replace('{total}', String(slides.length))}</span>
        <button type="button" className={styles.nav} onClick={() => go(index + 1)} disabled={index === slides.length - 1} aria-label={props.nextLabel} title={props.nextLabel}><ChevronRight size={18} aria-hidden="true" /></button>
      </div>
      <div className={styles.strip}>
        {slides.map((s, i) => <Thumb key={s.number} slide={s} active={i === index} onPick={() => go(i)} />)}
      </div>
    </div>
  );
}

export const PptxViewer: React.FC<PptxViewerProps> = (props) => {
  const state = useSlides(props.src);
  if (state.status === 'loading') return <p className={styles.note}>{props.loadingText}</p>;
  if (state.status === 'failed') return <p className={styles.note}>{props.failedText}</p>;
  return <Deck slides={state.slides} props={props} />;
};
