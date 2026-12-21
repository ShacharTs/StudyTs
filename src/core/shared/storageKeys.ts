export const STORAGE_KEYS = {
  stepsDrawerOpen: 'stepsDrawerOpen',
  lang: 'lang',
  blockStyle: 'blockStyle',
  uiScale: 'uiScale',
  themeMode: 'themeMode',
  sidebarOpen: 'sidebarOpen',
  aiCustomRules: 'aiCustomRules',
  aiDirectProvider: 'aiDirectProvider',
  aiOmnirouteKey: 'aiOmnirouteKey',
  aiCustomBaseUrl: 'aiCustomBaseUrl',
  aiDirectModel: 'aiDirectModel',
  aiOmnirouteModel: 'aiOmnirouteModel',
  aiSourceEditing: 'aiSourceEditing',
  aiPendingTurn: 'aiPendingTurn',
  aiPanelWidth: 'aiPanelWidth',
  aiChatAutoscroll: 'aiChatAutoscroll',
  canvasPalette: 'canvasPalette',
  // Legacy design switch value; removed once at boot, never read or written again.
  // ponytail: one-time cleanup, delete after two releases
  legacyDesignVersion: 'designVersion',
  visitHistory: 'visitHistory',
  sidebarExpandedWeeks: 'sidebarExpandedWeeks',
  // Legacy single right-dock flag; read once as the Properties default, never written again.
  canvasRightDockOpen: 'canvasRightDockOpen',
  canvasPanelsOpen: 'canvasPanelsOpen',
  canvasRulerVisible: 'canvasRulerVisible',
  canvasRightColumnWidth: 'canvasRightColumnWidth',
  canvasPropertiesSections: 'canvasPropertiesSections',
  preMigrationBackupPrefix: 'preMigrationBackup:',
  // Per-course keys: the prefix plus the course id.
  courseTabPrefix: 'studyts.courseTab.',
  hiddenSourcesPrefix: 'studyts.examStudio.hiddenSources.',
} as const;

export function getProviderKeyStorageName(provider: string): string {
  return `ai_${provider}_key`;
}
