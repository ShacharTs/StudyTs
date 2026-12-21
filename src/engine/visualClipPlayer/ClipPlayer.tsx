import { useEffect, useRef } from 'react';
import type { ClipVisualSpec as VisualSpec } from '@core/types/visualSpec';
import { buildClipTimeline, isPosterFrame, renderClipFrame } from './clipTimeline';
import { getPlaybackMs, subscribePlaybackMs } from './lessonClock';
import playerStyles from './ClipPlayer.module.css';

import { drawElement } from './drawElement';

// The lesson's preview. It owns no frame loop: it draws once when it mounts or the spec changes, and again whenever the
// lesson clock notifies. Each draw seeks the timeline to the clock and writes transforms, opacity and visibility straight
// onto the element nodes, so React does not re-render and the one playback loop stays the only thing scheduling frames.
export function ClipPlayer({ spec, played = true }: { spec: VisualSpec; played?: boolean }) {
  const groupNodes = useRef(new Map<string, SVGGElement>());
  const subtitleNode = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const clip = buildClipTimeline(spec);
    const draw = () => {
      const ms = getPlaybackMs();
      const subtitle = renderClipFrame(clip, spec, ms, groupNodes.current, isPosterFrame(ms, played)) ?? '';
      // The subtitle changes only at narration boundaries, so its text is written only when it differs.
      if (subtitleNode.current && subtitleNode.current.textContent !== subtitle) subtitleNode.current.textContent = subtitle;
    };
    // The clock skips equal values, so a view that mounts at the current time would otherwise never draw.
    draw();
    const unsubscribe = subscribePlaybackMs(draw);
    return () => {
      unsubscribe();
      clip.timeline.pause();
    };
  }, [spec, played]);

  return (
    <div className={playerStyles.root}>
      <svg viewBox={spec.viewBox} width="100%" height="100%" aria-hidden="true" focusable="false">
        {spec.elements.map((element) => (
          <g
            key={element.id}
            ref={(node) => {
              if (node) groupNodes.current.set(element.id, node);
              else groupNodes.current.delete(element.id);
            }}
          >
            {drawElement(element)}
          </g>
        ))}
      </svg>
      <div ref={subtitleNode} className={playerStyles.subtitle} aria-live="polite" />
    </div>
  );
}
