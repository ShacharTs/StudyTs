// Single renderer for question text, figures and code. Same Markdown pipeline as the AI chat,
// plus figures from the exam bank. Every segment has its own error boundary so one bad
// formula or figure shows its raw source instead of blanking the whole question.
import { Component, useMemo, type ErrorInfo, type ReactNode } from 'react';
import { Latex } from '@engine/latex';
import type { VisualSpec } from '@core/types/visualSpec';
import { drawElement } from '@engine/visualClipPlayer';
import { useTranslation } from '@i18n';
import type { ExamFigure } from '@core/shared/examBank';
import { splitFencedCode, type MessageSegment } from '../../ai/messageSegments';
import { CodeBlock } from '../../ai/CodeBlock';
import styles from './QuestionContent.module.css';
import { areaLog } from '../../../core/logger';

const examsLog = areaLog('exams');

interface QuestionContentLabels {
  code: string;
  figure: string;
}

interface QuestionContentProps {
  text: string;
  figures?: ExamFigure[];
  inline?: boolean;
  labels?: QuestionContentLabels;
}

const DEFAULT_LABELS: QuestionContentLabels = { code: 'code', figure: 'figure' };

interface BoundaryProps {
  raw: string;
  children: ReactNode;
}

interface BoundaryState {
  failed: boolean;
}

class SegmentBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { failed: false };

  static getDerivedStateFromError(): BoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    examsLog.error('A question part failed to draw', { componentStack: info.componentStack ?? undefined }, error);
  }

  render() {
    if (this.state.failed) {
      // Direction auto keeps Hebrew text readable; the raw source is still the user's content.
      return (
        <div className={styles.fallback} dir="auto">
          {this.props.raw}
        </div>
      );
    }
    return this.props.children;
  }
}

function renderSpecStage(spec: VisualSpec) {
  return (
    <svg viewBox={spec.viewBox} className={styles.stage} role="img" aria-label={spec.id}>
      {spec.elements.map((element) => <g key={element.id}>{drawElement(element)}</g>)}
    </svg>
  );
}

function FigureView({ figure }: { figure: ExamFigure }) {
  if (figure.kind === 'image') {
    return (
      <figure className={styles.figure}>
        <img className={styles.image} src={figure.src} alt={figure.caption ?? ''} loading="lazy" />
        {figure.caption && <figcaption className={styles.caption}>{figure.caption}</figcaption>}
      </figure>
    );
  }
  return (
    <figure className={styles.figure}>
      {renderSpecStage(figure.spec)}
      {figure.caption && <figcaption className={styles.caption}>{figure.caption}</figcaption>}
    </figure>
  );
}

export function QuestionContent({ text, figures, inline = false, labels = DEFAULT_LABELS }: QuestionContentProps) {
  const { val } = useTranslation();
  const segments = useMemo(() => splitFencedCode(text), [text]);

  if (inline) {
    return (
      <span className={styles.inlineRoot}>
        {segments.map((segment, index) => {
          if (segment.kind === 'code') {
            return (
              <span key={index} className={styles.tag}>
                {labels.code}
              </span>
            );
          }
          if (!segment.text.trim()) return null;
          return (
            <SegmentBoundary key={index} raw={segment.text}>
              <span dir="auto">
                <Latex text={segment.text} />
              </span>
            </SegmentBoundary>
          );
        })}
        {figures?.map((_, index) => (
          <span key={`figure-${index}`} className={styles.tag}>
            {labels.figure}
          </span>
        ))}
      </span>
    );
  }

  // Nothing to show draws nothing, so an answer without pictures leaves no empty gap.
  if (!text && !figures?.length) return null;

  return (
    <div className={styles.root}>
      {segments.map((segment, index) => renderSegment(segment, index, val))}
      {figures?.map((figure, index) => (
        <SegmentBoundary key={`figure-${index}`} raw={figure.caption ?? ''}>
          <FigureView figure={figure} />
        </SegmentBoundary>
      ))}
    </div>
  );
}

function renderSegment(segment: MessageSegment, index: number, val: (input?: unknown) => string) {
  if (segment.kind === 'code') {
    // Unclosed fences arrive as code too; showing them as code keeps the content visible while streaming.
    return (
      <SegmentBoundary key={index} raw={segment.code}>
        <CodeBlock code={segment.code} language={segment.language} val={val} />
      </SegmentBoundary>
    );
  }
  if (!segment.text.trim()) return null;
  return (
    <SegmentBoundary key={index} raw={segment.text}>
      <div className={styles.text} dir="auto">
        <Latex text={segment.text} />
      </div>
    </SegmentBoundary>
  );
}
