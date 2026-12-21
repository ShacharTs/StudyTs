/**
 * Settings. Figma 04 Settings (B): a page in the main window with a grouped SettingsNav (App / AI / System) and a
 * 720px content column that starts with a stacked PageHeader. `layout="modal"` keeps the same body in a dialog for
 * shells that have no main column to give up (the Studio).
 */
import React, { useState, useEffect, useRef, type RefObject } from 'react';
import { X, Palette, Bot, PlugZap, HardDrive, Terminal, CircleArrowUp } from 'lucide-react';
import { useTranslation } from '../../i18n';
import { COMMON_TEXT, SETTINGS_TEXT, UPDATE_TEXT } from '../../i18n/dictionary';
import { AppearanceSettingsTab } from './AppearanceSettingsTab';
import { StorageSettingsTab } from './StorageSettingsTab';
import { LogsSettingsTab } from './LogsSettingsTab';
import { UpdateSettingsTab } from './UpdateSettingsTab';
import { ShutdownControl } from './ShutdownControl';
import { shutdownText } from './shutdownText';
import { SettingsNav, type SettingsNavGroup } from './SettingsNav';
import { McpSettingsPanel } from '../mcp/McpSettingsPanel';
import { McpTutorialModal } from '../mcp/McpTutorialModal';
import { useAiConnectionSettings } from '../ai/useAiConnectionSettings';
import { AiSettingsTab } from '../ai/AiSettingsTab';
import { IconButton, PageHeader } from '../designNext/ui';
import styles from './AppSettingsModal.module.css';

export type SettingsTabId = 'appearance' | 'ai' | 'mcp' | 'storage' | 'logs' | 'updates';

type Val = (input?: unknown) => string;

const INTRO: Record<SettingsTabId, unknown> = {
  appearance: SETTINGS_TEXT.appearanceIntro,
  ai: SETTINGS_TEXT.aiIntro,
  mcp: SETTINGS_TEXT.mcpIntro,
  storage: SETTINGS_TEXT.storageIntro,
  updates: SETTINGS_TEXT.updatesIntro,
  logs: SETTINGS_TEXT.logsIntro,
};

function buildGroups(val: Val): SettingsNavGroup<SettingsTabId>[] {
  return [
    { label: val(SETTINGS_TEXT.groupApp), items: [{ id: 'appearance', icon: Palette, label: val(SETTINGS_TEXT.tabAppearance) }] },
    {
      label: val(SETTINGS_TEXT.groupAi),
      items: [
        { id: 'ai', icon: Bot, label: val(SETTINGS_TEXT.tabAi) },
        { id: 'mcp', icon: PlugZap, label: val(SETTINGS_TEXT.tabMcp) },
      ],
    },
    {
      label: val(SETTINGS_TEXT.groupSystem),
      items: [
        { id: 'storage', icon: HardDrive, label: val(SETTINGS_TEXT.tabStorage) },
        { id: 'updates', icon: CircleArrowUp, label: val(UPDATE_TEXT.tabTitle) },
        { id: 'logs', icon: Terminal, label: val(SETTINGS_TEXT.tabLogs) },
      ],
    },
  ];
}

// Both the page and the dialog get an X, so Settings can be closed without hunting for the rail.
function CloseAction({ label, onClose }: { label: string; onClose: () => void }) {
  return <IconButton icon={X} label={label} onClick={onClose} />;
}

// Logs get the wide column (Figma runs the log table across the content area).
function columnClass(tab: SettingsTabId): string {
  return tab === 'logs' ? `${styles.column} ${styles.wide}` : styles.column;
}

// Move focus in and give it back to the trigger on close; Escape leaves Settings in both layouts.
function useDialogFocus(rootRef: RefObject<HTMLDivElement | null>, isOpen: boolean, onClose: () => void, isTutorialOpen: boolean) {
  useEffect(() => {
    if (!isOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    rootRef.current?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isTutorialOpen) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      previous?.focus?.();
    };
  }, [rootRef, isOpen, onClose, isTutorialOpen]);
}

interface SettingsTabBodyProps {
  tab: SettingsTabId;
  val: ReturnType<typeof useTranslation>['val'];
  conn: ReturnType<typeof useAiConnectionSettings>;
  sourceEditingEnabled: boolean;
  setSourceEditingEnabled: (enabled: boolean) => void;
  onOpenTutorial: () => void;
}

// The panel of the open section.
function SettingsTabBody({ tab, val, conn, sourceEditingEnabled, setSourceEditingEnabled, onOpenTutorial }: SettingsTabBodyProps) {
  switch (tab) {
    case 'appearance':
      return <AppearanceSettingsTab val={val} />;
    case 'ai':
      return <AiSettingsTab val={val} conn={conn} sourceEditingEnabled={sourceEditingEnabled} setSourceEditingEnabled={setSourceEditingEnabled} />;
    case 'mcp':
      return <McpSettingsPanel val={val} onOpenTutorial={onOpenTutorial} />;
    case 'storage':
      return <StorageSettingsTab val={val} />;
    case 'updates':
      return <UpdateSettingsTab />;
    case 'logs':
      return <LogsSettingsTab val={val} />;
    default:
      return null;
  }
}

interface AppSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: SettingsTabId;
  sourceEditingEnabled: boolean;
  setSourceEditingEnabled: (enabled: boolean) => void;
  /** `page` fills the main column (Figma B); `modal` is a dialog over the app. */
  layout?: 'page' | 'modal';
  /** Told the open section's title, so the top bar can show where you are. */
  onSectionChange?: (title: string) => void;
}

export const AppSettingsModal: React.FC<AppSettingsModalProps> = ({
  isOpen,
  onClose,
  initialTab = 'appearance',
  sourceEditingEnabled,
  setSourceEditingEnabled,
  layout = 'modal',
  onSectionChange,
}) => {
  const { val } = useTranslation();
  const [activeTab, setActiveTab] = useState<SettingsTabId>(initialTab);
  const [isTutorialOpen, setIsTutorialOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const conn = useAiConnectionSettings();

  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab, isOpen]);

  useDialogFocus(rootRef, isOpen, onClose, isTutorialOpen);

  const groups = buildGroups(val);
  const group = groups.find((g) => g.items.some((item) => item.id === activeTab));
  const tabLabel = group?.items.find((item) => item.id === activeTab)?.label ?? '';
  useEffect(() => {
    if (isOpen) onSectionChange?.(tabLabel);
  }, [isOpen, tabLabel, onSectionChange]);

  if (!isOpen) return null;

  const body = (
    <div className={styles.layout}>
      <SettingsNav
        title={val(SETTINGS_TEXT.settingsTitle)}
        filterPlaceholder={val(SETTINGS_TEXT.findSetting)}
        noMatch={val(SETTINGS_TEXT.noMatchingSetting)}
        groups={groups}
        active={activeTab}
        onSelect={setActiveTab}
        footer={
          <ShutdownControl text={shutdownText(val)} />
        }
      />
      <div className={styles.content}>
        <div className={columnClass(activeTab)}>
          <PageHeader eyebrow={group?.label} title={tabLabel} intro={val(INTRO[activeTab])} actions={<CloseAction label={val(COMMON_TEXT.close)} onClose={onClose} />} />
          <SettingsTabBody tab={activeTab} val={val} conn={conn} sourceEditingEnabled={sourceEditingEnabled} setSourceEditingEnabled={setSourceEditingEnabled} onOpenTutorial={() => setIsTutorialOpen(true)} />
        </div>
      </div>
    </div>
  );

  const tutorial = <McpTutorialModal isOpen={isTutorialOpen} onClose={() => setIsTutorialOpen(false)} val={val} />;

  if (layout === 'page') {
    return (
      <div ref={rootRef} className={styles.page} role="region" aria-labelledby="app-settings-title" tabIndex={-1}>
        {body}
        {tutorial}
      </div>
    );
  }

  return (
    <div className={styles.backdrop} onClick={onClose}>
      <div
        ref={rootRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-settings-title"
        tabIndex={-1}
        className={styles.dialog}
        onClick={(e) => e.stopPropagation()}
      >
        {body}
      </div>
      {tutorial}
    </div>
  );
};
