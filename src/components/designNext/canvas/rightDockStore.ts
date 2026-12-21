import { useSyncExternalStore } from 'react';
import { readPref, writePref } from '@core/shared/prefs';
import { STORAGE_KEYS } from '@core/shared/storageKeys';

/** The AI panel is a right-dock panel too, toggled from the rail like Layers and Pages. */
export type RightPanelId = 'layers' | 'pages' | 'properties' | 'ai';
/** The right column is a swap group: one panel at a time, or none (the dock is closed). */
export type RightChoice = RightPanelId | 'none';

/** Order of the canvas page-group icons on the rail. The AI icon sits in the app rail, not here. */
export const RIGHT_PANEL_ORDER: RightPanelId[] = ['layers', 'pages', 'properties'];

const CHOICES: RightChoice[] = [...RIGHT_PANEL_ORDER, 'ai', 'none'];
const DEFAULT_CHOICE: RightChoice = 'properties';
const CHANGE_EVENT = 'studyts:right-panels-change';

function isChoice(value: string): value is RightChoice {
  return (CHOICES as string[]).includes(value);
}

// Older builds stored three independent flags as JSON; read them once. Properties won when it was on.
function choiceFromLegacyFlags(raw: string): RightChoice {
  try {
    const parsed = JSON.parse(raw) as Partial<Record<RightPanelId, boolean>>;
    if (parsed.properties) return 'properties';
    return parsed.layers ? 'layers' : 'none';
  } catch {
    // A corrupt value only loses the saved choice; the default applies.
    return DEFAULT_CHOICE;
  }
}

function readChoice(raw: string | null, legacy: string | null): RightChoice {
  if (raw && isChoice(raw)) return raw;
  if (raw) return choiceFromLegacyFlags(raw);
  // The old single-dock flag: '0' meant Properties was closed, and Layers was the other default.
  return legacy === '0' ? 'layers' : DEFAULT_CHOICE;
}

// Cached by the raw stored text, so the snapshot stays referentially stable for useSyncExternalStore.
let lastSignature = '';
let lastChoice: RightChoice = DEFAULT_CHOICE;

export function getPanelChoice(): RightChoice {
  const raw = readPref(STORAGE_KEYS.canvasPanelsOpen);
  const legacy = readPref(STORAGE_KEYS.canvasRightDockOpen);
  const signature = `${raw ?? ''}|${legacy ?? ''}`;
  if (signature !== lastSignature) {
    lastSignature = signature;
    lastChoice = readChoice(raw, legacy);
  }
  return lastChoice;
}

function setPanelChoice(choice: RightChoice): void {
  writePref(STORAGE_KEYS.canvasPanelsOpen, choice);
  // Same-tab listeners: the storage event only fires in other tabs and windows.
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Figma B: Properties, Layers and Pages are tabs of one Inspector column, opened from one rail icon. */
export const INSPECTOR_TABS: RightPanelId[] = ['properties', 'layers', 'pages'];

export function isInspectorChoice(choice: RightChoice): boolean {
  return (INSPECTOR_TABS as RightChoice[]).includes(choice);
}

// The tab to reopen the Inspector on; kept for the session so closing and reopening returns to it.
let lastInspectorTab: RightPanelId = 'properties';

/** Rail Inspector icon: closes the Inspector when it shows, else opens it on the last used tab. */
export function toggleInspector(): void {
  const current = getPanelChoice();
  if (isInspectorChoice(current)) {
    lastInspectorTab = current as RightPanelId;
    setPanelChoice('none');
  } else {
    setPanelChoice(lastInspectorTab);
  }
}

/** Inspector tab bar: swaps the panel and keeps the column open. */
export function showInspectorTab(id: RightPanelId): void {
  lastInspectorTab = id;
  setPanelChoice(id);
}

/** Clicking the shown panel's icon closes the column; clicking another icon swaps to it. */
export function togglePanelChoice(id: RightPanelId): void {
  setPanelChoice(getPanelChoice() === id ? 'none' : id);
}

/** The panel the column shows, as a list, so the column code reads the same for one or more. */
export function visiblePanels(choice: RightChoice): RightPanelId[] {
  return choice === 'none' ? [] : [choice];
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

/** The rail's icons and the right column read the same choice, so both update together. */
export function usePanelChoice(): RightChoice {
  return useSyncExternalStore(subscribe, getPanelChoice, () => DEFAULT_CHOICE);
}
