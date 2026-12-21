# SVG step lessons with Anime.js

Use `@engine/visualStepPlayer` for step playback. The course player chooses the renderer from the model shape. The shared `VisualSpec` type accepts both steps and timed clips.

## Timing

A step's tweens use milliseconds relative to its start. The latest tween end or explicit duration sets its boundary. A narration-only step gets reading time. A static opening frame stays at zero until the first action. Lesson-wide tweens use absolute time and can span several navigation points.

Author steps and lesson-wide tracks with native Anime.js tweens, keyframes, and SVG elements. The compact form uses milliseconds for duration and delay. The expanded track format uses seconds. A loop inside a step ends with that step. A top-level loop runs through the lesson.

## Playback and export

- `buildStepTimeline.ts` builds a single paused timeline. Each step gets a label and a stop.
- `GenericSvgStage.tsx` draws the SVG. Targets are element ids with a letter first, followed by letters, digits, underscores or hyphens.
- `useStepTimeline.ts` handles navigation, seeking, scrubbing and playback rate.
- `StepLesson.tsx` connects the player to the drawer and saved position.
- `exportStepVideo.ts` drives the same SVG and timeline with a deterministic frame schedule.

Input validation and layout checks live in `src/core/validation/visualSpec/`. The in-app assistant and the MCP server use `src/core/aiTools/visualLectureSpec.ts` to produce the same lesson format. See the examples under `data/animejs/week01/lectures/`.
