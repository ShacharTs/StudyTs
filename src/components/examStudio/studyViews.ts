/** The Study tab's views, in StudyBar order. */
import type { StudyTextKey } from './shared/studyLabels';

export type StudyViewKey = 'overview' | 'redo' | 'bank' | 'sources';

export const VIEWS: ReadonlyArray<{ key: StudyViewKey; text: StudyTextKey }> = [
  { key: 'overview', text: 'viewOverview' }, { key: 'bank', text: 'viewBank' }, { key: 'sources', text: 'viewSources' }, { key: 'redo', text: 'viewRedo' },
];
