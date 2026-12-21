// Kept apart from the exporter so the UI can show the settings without loading the encoder and the stage renderer.
export type ExportFps = 30 | 60;
export const EXPORT_FPS_OPTIONS: readonly ExportFps[] = [30, 60];
export const VIDEO_WIDTH = 1920;
export const VIDEO_HEIGHT = 1080;
export const VIDEO_FPS: ExportFps = 30;
