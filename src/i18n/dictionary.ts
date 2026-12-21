import { mergeLocales } from './mergeLocales';
import aiCatalogEn from './ai/en.json';
import aiCatalogHe from './ai/he.json';
import appShellEn from './appShell/en.json';
import appShellHe from './appShell/he.json';
import visualAuthoringEn from './visualAuthoring/en.json';
import visualAuthoringHe from './visualAuthoring/he.json';
import examStudioEn from './examStudio/en.json';
import examStudioHe from './examStudio/he.json';

const aiEn = aiCatalogEn.ai;
const aiHe = aiCatalogHe.ai;
const { buttons: buttonsEn, common: commonEn, home: homeEn, patchNotes: patchNotesEn, player: playerEn, settings: settingsEn, status: statusEn, update: updateEn, mcp: mcpEn, hub: hubEn } = appShellEn;
const { buttons: buttonsHe, common: commonHe, home: homeHe, patchNotes: patchNotesHe, player: playerHe, settings: settingsHe, status: statusHe, update: updateHe, mcp: mcpHe, hub: hubHe } = appShellHe;
const { canvas: canvasEn } = visualAuthoringEn;
const { canvas: canvasHe } = visualAuthoringHe;

// One export per UI area; each pairs the English and Hebrew JSON catalogs in src/i18n/<folder>/.
export const AI_TEXT = mergeLocales(aiEn, aiHe);
export const BUTTONS_TEXT = mergeLocales(buttonsEn, buttonsHe);
export const COMMON_TEXT = mergeLocales(commonEn, commonHe);
export const HOME_TEXT = mergeLocales(homeEn, homeHe);
export const HUB_TEXT = mergeLocales(hubEn, hubHe);
export const MCP_TEXT = mergeLocales(mcpEn, mcpHe);
export const PATCH_NOTES_TEXT = mergeLocales(patchNotesEn, patchNotesHe);
export const PLAYER_TEXT = mergeLocales(playerEn, playerHe);
export const SETTINGS_TEXT = mergeLocales(settingsEn, settingsHe);
export const STATUS_TEXT = mergeLocales(statusEn, statusHe);
export const UPDATE_TEXT = mergeLocales(updateEn, updateHe);

const { patterns, presets, header, media, ...canvasText } = mergeLocales(canvasEn, canvasHe);
export const CANVAS_TEXT = canvasText;
export const CANVAS_PATTERNS_TEXT = patterns;
export const CANVAS_PRESETS_TEXT = presets;
export const CANVAS_HEADER_TEXT = header;
export const EXAM_STUDIO_TEXT = mergeLocales(examStudioEn, examStudioHe);
export const MEDIA_TEXT = media;
