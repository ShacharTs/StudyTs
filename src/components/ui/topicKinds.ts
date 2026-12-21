/**
 * The one list of topic kinds. The type picker, the icons and the badges all read from here, so a new kind
 * is one entry plus its view in AppMainContent. Its i18n keys must exist in src/i18n/appShell/*.json.
 */
import { type LucideIcon, File, FileText, Play } from 'lucide-react';
import { HUB_TEXT, useTranslation } from '@i18n';

export type TopicKind = 'canvas' | 'stepPlayer' | 'file';

export interface TopicKindEntry {
  kind: TopicKind;
  label: typeof HUB_TEXT.topicKindCanvas;
  hint: typeof HUB_TEXT.topicTypeCanvasHint;
  Icon: LucideIcon;
  /** Which colour token the icon uses: the player accent or the default page accent. */
  tone: 'canvas' | 'player';
}

// Order here is the order the type picker shows.
export const TOPIC_KINDS: readonly TopicKindEntry[] = [
  { kind: 'canvas', label: HUB_TEXT.topicKindCanvas, hint: HUB_TEXT.topicTypeCanvasHint, Icon: File, tone: 'canvas' },
  { kind: 'stepPlayer', label: HUB_TEXT.topicKindPlayer, hint: HUB_TEXT.topicTypePlayerHint, Icon: Play, tone: 'player' },
  { kind: 'file', label: HUB_TEXT.topicKindFile, hint: HUB_TEXT.topicTypeFileHint, Icon: FileText, tone: 'canvas' },
];

export function topicKindEntry(kind: TopicKind): TopicKindEntry {
  const entry = TOPIC_KINDS.find((candidate) => candidate.kind === kind);
  if (!entry) throw new Error(`Unknown topic kind '${kind}'`);
  return entry;
}

/** The name of a topic kind in the current language, for a visible label next to its icon. */
export function useTopicKindLabel(kind: TopicKind): string {
  const { val } = useTranslation();
  return val(topicKindEntry(kind).label);
}
